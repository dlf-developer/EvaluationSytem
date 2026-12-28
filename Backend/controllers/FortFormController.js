const mongoose = require("mongoose");
const User = require("../models/User");
const sendEmail = require("../utils/emailService");
const Form1 = require("../models/Form1");
const Notification = require("../models/notification");
const Activity = require("../models/Activity");
const { isValidObjectId } = require("../utils/securityHelpers");
const { mergeForm1Section } = require("../utils/formOneHelper");
const { DOC_OWNER_FIELDS, hasRecordScopeAccess } = require("../utils/permissionScope");

// Create Form
exports.createForm = async (req, res) => {
  const {
    className,
    section,
    date,
    isCoordinator,
    coordinatorID,
    isTeacher,
    teacherID,
    observerID,
  } = req.body;
  const userId = req?.user?.id;

  try {
    if (!className || !section || !date || (!isCoordinator && !isTeacher)) {
      return res.status(400).json({ message: "Missing required fields." });
    }

    let recipient, recipientType;
    let formData;

    // Determine recipient type and fetch data
    if (isCoordinator && coordinatorID) {
      recipient = await User.findById(coordinatorID);
      recipientType = "Coordinator";
    } else if (isTeacher && teacherID) {
      recipient = await User.findById(teacherID);
      recipientType = "Teacher";
    }

    if (!recipient) {
      return res.status(404).json({ message: `${recipientType} not found.` });
    }

    formData = new Form1({
      userId,
      className,
      section,
      date: new Date(date),
      isCoordinator,
      isTeacher,
      coordinatorID: isCoordinator ? coordinatorID : undefined,
      teacherID: isTeacher ? teacherID : undefined,
      observerForm: {},
      teacherForm: {},
    });

    await formData.save();

    // Send email and notification
    const recipientEmail = recipient?.email;
    if (recipientEmail) {
      const subject = "New Fortnightly Monitor Form Created";
      const body = `A new Fortnightly Monitor Form has been created for Class: ${className}, Section: ${section}. 
        Click here to fill the form: https://abcd.com/form/${formData._id}`;
      // sendEmail(recipientEmail, subject, body);

      const notification = new Notification({
        title: `You are invited to fill the Fortnightly Monitor Form`,
        route: `/fortnightly-monitor/create/${formData._id}`,
        reciverId: recipient._id,
        date: new Date(),
        status: "unSeen",
      });
      await notification.save();
    }

    res
      .status(201)
      .json({
        message: "Fortnightly Monitor created successfully!",
        form: formData,
      });
  } catch (error) {
    console.error("Error creating Fortnightly Monitor:", error);
    res
      .status(500)
      .json({ message: "Error creating Fortnightly Monitor.", error });
  }
};

// Form Initiation (Enforces strictly 1 teacher per form)
exports.FormInitiation = async (req, res) => {
  const { isTeacher, teacherIDs, teacherID } = req.body;
  const userId = req?.user?.id;

  try {
    let rawId = teacherID || (Array.isArray(teacherIDs) ? teacherIDs[0] : teacherIDs);
    if (rawId && typeof rawId === "object") {
      rawId = rawId._id || rawId.value || rawId.id || null;
    }
    const cleanTeacherId = rawId ? String(rawId).trim() : "";

    if (!cleanTeacherId || !mongoose.Types.ObjectId.isValid(cleanTeacherId) || !/^[a-f\d]{24}$/i.test(cleanTeacherId)) {
      return res.status(400).json({ message: "Please select a valid teacher." });
    }

    if (userId && cleanTeacherId === userId.toString()) {
      return res.status(400).json({ message: "You cannot initiate a form to yourself." });
    }

    const teacher = await User.findById(cleanTeacherId);
    if (!teacher) {
      return res.status(404).json({ message: "Selected teacher not found." });
    }

    const formData = new Form1({
      userId,
      isTeacher: true,
      isObserverInitiation: true,
      observerForm: {},
      teacherForm: {},
      teacherID: teacher._id,
    });

    await formData.save();

    const notification = new Notification({
      title: `You are invited to fill the Fortnightly Monitor Form`,
      route: `/fortnightly-monitor/initiate/create/${formData._id}`,
      reciverId: teacher._id,
      date: new Date(),
      status: "unSeen",
    });
    await notification.save();

    return res
      .status(201)
      .json({ message: "Form created successfully!", forms: [formData], form: formData });
  } catch (error) {
    console.error("Error initiating forms:", error);
    res.status(500).json({ message: "Error initiating forms.", error });
  }
};

// Get Forms for User (Teacher View)
exports.getUserForm = async (req, res) => {
  const { getUserForm } = require("./FormOneController");
  return getUserForm(req, res);
};

// Get Observer Dashboard
exports.getObserverDashboard = async (req, res) => {
  const { observerID, TeacherID } = req.body;

  try {
    const queryFilter = req.sessionDateFilter ? { createdAt: req.sessionDateFilter } : {};
    let query = { ...queryFilter };
    if (observerID) {
      query = { isCoordinatorComplete: false, coordinatorID: observerID, ...queryFilter };
    } else if (TeacherID) {
      query = { isTeacherComplete: false, teacherID: TeacherID, ...queryFilter };
    }

    const forms = await Form1.find(query)
      .populate("teacherID", "-password")
      .populate("coordinatorID", "-password")
      .populate("userId", "-password");

    if (forms.length === 0) {
      return res
        .status(404)
        .json({ message: "No forms available for filling." });
    }

    res.status(200).json({ forms });
  } catch (error) {
    console.error("Error fetching dashboard data:", error);
    res.status(500).json({ message: "Error fetching dashboard data.", error });
  }
};

// Reusable populate options
const populateOptions = [
  {
    path: "teacherID",
    select: "-password -mobile -employeeId -customId",
  },
  {
    path: "userId",
    select: "-password -mobile -employeeId -customId",
  },
  {
    path: "coordinatorID",
    select: "-password -mobile -employeeId -customId",
  },
];

exports.GetObserverForm01 = async (req, res) => {
  const { GetObserverForm01 } = require("./FormOneController");
  return GetObserverForm01(req, res);
};

//teacher form 1 ko jab edit karta hai tab tab ye function kam karta hai
exports.EditUpdate = async (req, res) => {
  const formId = req.params.id;
  const userId = req?.user?.id;

  if (!isValidObjectId(formId)) {
    return res.status(400).json({ message: "Valid Form ID is required", success: false });
  }

  try {
    const { observerForm, teacherForm } = req.body;

    // Check if at least one update field is provided
    if (!observerForm && !teacherForm) {
      return res.status(400).json({ message: "No update data provided", success: false });
    }

    const existingForm = await Form1.findById(formId);
    if (!existingForm) {
      return res
        .status(404)
        .json({ message: "Form not found", success: false });
    }

    const allowed = await hasRecordScopeAccess(
      existingForm,
      req.permissionScope || "all",
      req.user,
      DOC_OWNER_FIELDS.fortnightly
    );
    if (!allowed) {
      return res.status(403).json({ message: "You do not have permission to update this form.", success: false });
    }

    let processedObserver = null;
    if (observerForm && typeof observerForm === "object") {
      processedObserver = mergeForm1Section(existingForm.observerForm, observerForm);
    }

    let processedTeacher = null;
    if (teacherForm && typeof teacherForm === "object") {
      processedTeacher = mergeForm1Section(existingForm.teacherForm, teacherForm);
    }

    // Find and update the form, marking evaluation complete when answered questions exist
    const updateData = {
      ...(processedObserver && { observerForm: processedObserver.merged }),
      ...(processedTeacher && { teacherForm: processedTeacher.merged }),
    };

    if (processedObserver && processedObserver.answeredCount > 0) {
      updateData.isCoordinatorComplete = true;
      updateData.isDraft = false;
      updateData.currentStep = 3;
      if (!existingForm.ObserverSubmissionDate) {
        updateData.ObserverSubmissionDate = new Date();
      }
    }

    if (processedTeacher && processedTeacher.answeredCount > 0) {
      updateData.isTeacherComplete = true;
      updateData.isDraft = false;
      if (!existingForm.TeacherSubmissionDate) {
        updateData.TeacherSubmissionDate = new Date();
      }
    }

    const updatedForm = await Form1.findByIdAndUpdate(formId, updateData, {
      new: true,
    }).populate("teacherID coordinatorID userId");

    // Check if the form exists
    if (!updatedForm) {
      return res
        .status(404)
        .json({ message: "Form not found", success: false });
    }

    try {
      await Activity.findOneAndUpdate(
        {
          userId,
          "form1.router": `fortnightly-monitor/update/id`,
        },
        {
          $set: {
            title: "Fortnightly Monitor",
            "form1.message": "Fortnightly Monitor Form edit successfully",
            updatedAt: new Date(),
          },
        },
        {
          new: true,
          upsert: true,
        },
      );
    } catch (actErr) {
      console.error("Non-fatal Activity update error:", actErr.message);
    }

    // Send a success response
    res.status(200).json({
      message: "Form updated successfully!",
      success: true,
      form: updatedForm,
    });
  } catch (error) {
    console.error("Error updating form:", error);
    res.status(500).json({
      message: "Error updating the form.",
      error: error.message,
    });
  }
};

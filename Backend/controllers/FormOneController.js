const mongoose = require("mongoose");
const User = require("../models/User");
const sendEmail = require("../utils/emailService");
const { formInitiatedEmail, formCompletedEmail, reminderEmail } = require("../utils/emailTemplates");
const Form1 = require("../models/Form1");
const Notification = require("../models/notification");
const ClassDetails = require("../models/ClassDetails");
const activity = require("../models/Activity");
const { recordAuditLog, calculateDiff } = require("../utils/auditLogger");
const {
  escapeRegex,
  pickAllowed,
  isValidObjectId,
  isObserverOrAdmin,
} = require("../utils/securityHelpers");
const { mergeForm1Section } = require("../utils/formOneHelper");
const {
  DOC_OWNER_FIELDS,
  buildMongoScopeFilter,
  hasRecordScopeAccess,
  mergeMongoFilters,
} = require("../utils/permissionScope");

//jab teacher form 1 ko direct init karta hai tab ye function kam karta hai

exports.createForm = async (req, res) => {
  const {
    className,
    section,
    date,
    isCoordinator,
    coordinatorID,
    isTeacher,
    teacherID,
  } = req.body;
  const userId = req?.user?.id;
  try {
    let recipientEmail = "";
    let reciverId = "";
    let formData;

    const cleanCoordinatorId =
      coordinatorID && typeof coordinatorID === "object"
        ? coordinatorID._id || coordinatorID.value || coordinatorID.id
        : coordinatorID;
    const cleanTeacherId =
      teacherID && typeof teacherID === "object"
        ? teacherID._id || teacherID.value || teacherID.id
        : teacherID;

    // Determine the recipient based on role
    if (
      isCoordinator &&
      cleanCoordinatorId &&
      typeof cleanCoordinatorId === "string" &&
      mongoose.Types.ObjectId.isValid(cleanCoordinatorId)
    ) {
      if (cleanCoordinatorId.toString() === userId.toString()) {
        return res.status(400).json({ message: "You cannot assign yourself as the coordinator/observer." });
      }
      const coordinator = await User.findById(cleanCoordinatorId);
      if (coordinator?.email) {
        recipientEmail = coordinator.email;
        reciverId = coordinator._id;
      }

      let finalClassName = className;
      if (className && mongoose.Types.ObjectId.isValid(className) && /^[a-f\d]{24}$/i.test(className)) {
        const classData = await ClassDetails.findById(className);
        if (classData) finalClassName = classData.className;
      } else if (className) {
        const classData = await ClassDetails.findOne({ className });
        if (classData) finalClassName = classData.className;
      }

      if (!finalClassName) {
        return res
          .status(400)
          .json({ success: false, message: " Class and Section is Required!" });
      }

      formData = new Form1({
        userId,
        className: finalClassName,
        section,
        date: new Date(date),
        isCoordinator,
        coordinatorID: cleanCoordinatorId,
        isTeacher,
        observerForm: {}, // Defaults will apply
        teacherForm: {}, // Defaults will apply
      });
    } else if (
      isTeacher &&
      cleanTeacherId &&
      typeof cleanTeacherId === "string" &&
      mongoose.Types.ObjectId.isValid(cleanTeacherId)
    ) {
      if (cleanTeacherId.toString() === userId.toString()) {
        return res.status(400).json({ message: "You cannot assign yourself as the teacher." });
      }
      const teacher = await User.findById(cleanTeacherId);
      if (teacher?.email) {
        recipientEmail = teacher.email;
        reciverId = teacher._id;
      }

      let finalClassName = className;
      if (className && mongoose.Types.ObjectId.isValid(className) && /^[a-f\d]{24}$/i.test(className)) {
        const classData = await ClassDetails.findById(className);
        if (classData) finalClassName = classData.className;
      } else if (className) {
        const classData = await ClassDetails.findOne({ className });
        if (classData) finalClassName = classData.className;
      }

      formData = new Form1({
        userId,
        className: finalClassName,
        section,
        date: new Date(date),
        isCoordinator,
        isTeacher,
        teacherID: cleanTeacherId,
        observerForm: {}, // Defaults will apply
        teacherForm: {}, // Defaults will apply
      });
    }

    // Save the form
    if (!formData) {
      return res.status(400).json({
        message:
          "Invalid data. Either coordinator or teacher details are required.",
      });
    }

    await formData.save();

    recordAuditLog({
      req,
      action: 'CREATE',
      module: 'Fortnightly Monitor',
      targetId: formData._id,
      details: `Created Fortnightly Monitor form (Class: ${formData.className || ''} Section: ${section || ''})`,
    });

    const initiatorName = req?.user?.name || "Teacher";
    const tactivity = new activity({
      userId: userId,
      title: "Fortnightly Monitor",
      className: formData.className,
      section: section,
      userName: initiatorName,
      form1: {
        message: `A new Fortnightly Monitor form has been created by ${initiatorName}`,
        router: `/fortnightly-monitor/create/${formData._id}`,
      },
    });
    await tactivity.save();

    // Send email and notification if recipient exists
    if (recipientEmail) {
      const route = `/fortnightly-monitor/create/${formData._id}`;
      const emailData = formInitiatedEmail({
        recipientName: isCoordinator ? (await User.findById(coordinatorID))?.name : (await User.findById(teacherID))?.name,
        initiatorName: initiatorName,
        formTitle: "Fortnightly Monitor",
        formRoute: route,
        className: formData.className,
        section,
      });
      sendEmail(recipientEmail, emailData.subject, emailData.html).catch(e => console.error("Email error:", e));

      const notifications = new Notification({
        title: "You are invited to fill the Fortnightly Monitor Form",
        route,
        reciverId,
        date: new Date(),
        status: "unSeen",
      });
      await notifications.save();
    }
    res.status(201).json({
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

// jab observer form 1 ko init karata hai tab ye function kam karta hai
exports.FormInitiation = async (req, res) => {
  const { isTeacher, teacherIDs, teacherID, isCoordinator, coordinatorID, className, section } = req.body;
  const userId = req?.user?.id;
  const userIdName = req?.user?.name;

  try {
    let finalClassName = className;
    if (className && mongoose.Types.ObjectId.isValid(className) && /^[a-f\d]{24}$/i.test(className)) {
      const classData = await ClassDetails.findById(className);
      if (classData) finalClassName = classData.className;
    } else if (className) {
      const classData = await ClassDetails.findOne({ className });
      if (classData) finalClassName = classData.className;
    }

    // 1. Check if initiating for Coordinator
    const cleanCoordinatorId =
      coordinatorID && typeof coordinatorID === "object"
        ? coordinatorID._id || coordinatorID.value || coordinatorID.id
        : coordinatorID;

    if (
      isCoordinator &&
      cleanCoordinatorId &&
      typeof cleanCoordinatorId === "string" &&
      mongoose.Types.ObjectId.isValid(cleanCoordinatorId)
    ) {
      if (cleanCoordinatorId.toString() === userId.toString()) {
        return res.status(400).json({ message: "You cannot assign yourself as the coordinator/observer." });
      }
      const coordinator = await User.findById(cleanCoordinatorId);
      if (!coordinator?.email) {
        return res.status(400).json({ message: "Selected Coordinator does not have a valid email." });
      }

      const formData = new Form1({
        userId,
        isCoordinator: true,
        isTeacher: false,
        isObserverInitiation: true,
        observerForm: {},
        teacherForm: {},
        coordinatorID: coordinator._id,
        date: new Date(),
        className: finalClassName,
        section,
      });

      const savedForm = await formData.save();

      const newActivity = new activity({
        userId,
        title: "Fortnightly Monitor",
        form1: {
          message: "Fortnightly Monitor Form Created",
          router: `fortnightly-monitor/create/${savedForm._id}`,
        },
      });
      await newActivity.save().catch((err) => console.error("Activity save error:", err));

      const notification = new Notification({
        title: "You are invited to fill the Fortnightly Monitor Form",
        route: `/fortnightly-monitor/create/${savedForm._id}`,
        reciverId: coordinator._id,
        date: new Date(),
        status: "unSeen",
      });
      await notification.save().catch((err) => console.error("Notification save error:", err));

      try {
        const route = `fortnightly-monitor/create/${savedForm._id}`;
        const emailData = formInitiatedEmail({
          recipientName: coordinator.name,
          initiatorName: userIdName || req?.user?.name || "Admin",
          formTitle: "Fortnightly Monitor",
          formRoute: route,
          className: finalClassName,
          section,
        });
        await sendEmail(coordinator.email, emailData.subject, emailData.html);
      } catch (emailErr) {
        console.error("Email send error for coordinator:", coordinator.email, emailErr);
      }

      recordAuditLog({
        req,
        action: 'CREATE',
        module: 'Fortnightly Monitor',
        details: `Initiated Fortnightly Monitor for coordinator ${coordinator.name} (Class: ${finalClassName || ''} Section: ${section || ''})`,
      });

      return res.status(201).json({
        message: "Fortnightly Monitor created successfully!",
        form: savedForm,
        forms: [savedForm],
      });
    }

    // 2. Extract and sanitize teacher IDs
    let rawTeacherIds = teacherIDs;
    if (rawTeacherIds === undefined || rawTeacherIds === null || rawTeacherIds === "") {
      rawTeacherIds = teacherID ? [teacherID] : [];
    } else if (!Array.isArray(rawTeacherIds)) {
      rawTeacherIds = [rawTeacherIds];
    }

    const cleanTeacherIds = rawTeacherIds
      .map((item) => {
        if (!item) return null;
        if (typeof item === "object") {
          return item._id || item.value || item.id || null;
        }
        return typeof item === "string" ? item.trim() : String(item).trim();
      })
      .filter((id) => id && typeof id === "string" && mongoose.Types.ObjectId.isValid(id) && id.toString() !== userId.toString());

    const targetTeacherIds = cleanTeacherIds;
    if (targetTeacherIds.length > 0) {
      const teacherForms = await Promise.all(
        targetTeacherIds.map(async (teacherId) => {
          const teacher = await User.findById(teacherId);
          if (teacher) {
            const formData = new Form1({
              userId,
              isTeacher: true,
              isObserverInitiation: true,
              observerForm: {},
              teacherForm: {},
              teacherID: teacher._id,
              date: new Date(),
              className: finalClassName,
              section,
            });

            // Save the form
            const savedForm = await formData.save();

            // Save activity log
            const newActivity = new activity({
              userId,
              title: "Fortnightly Monitor",
              form1: {
                message: "Fortnightly Monitor Form Created",
                router: `fortnightly-monitor/create/${savedForm._id}`,
              },
            });
            await newActivity.save().catch((err) => console.error("Activity save error:", err));

            const notification = new Notification({
              title: "You are invited to fill the Fortnightly Monitor Form",
              route: `/fortnightly-monitor/create/${savedForm._id}`,
              reciverId: teacher._id,
              date: new Date(),
              status: "unSeen",
            });
            await notification.save().catch((err) => console.error("Notification save error:", err));

            // Send notification email to each initiated teacher
            if (teacher.email) {
              try {
                const route = `fortnightly-monitor/create/${savedForm._id}`;
                const emailData = formInitiatedEmail({
                  recipientName: teacher.name,
                  initiatorName: userIdName || req?.user?.name || "Observer",
                  formTitle: "Fortnightly Monitor",
                  formRoute: route,
                  className: finalClassName,
                  section,
                });
                await sendEmail(teacher.email, emailData.subject, emailData.html);
              } catch (emailErr) {
                console.error("Email send error for teacher:", teacher.email, emailErr);
              }
            }

            return savedForm;
          }
          return null;
        }),
      );

      const validForms = teacherForms.filter((form) => form !== null && form !== undefined);

      if (validForms.length > 0) {
        recordAuditLog({
          req,
          action: 'CREATE',
          module: 'Fortnightly Monitor',
          details: `Initiated Fortnightly Monitor for ${validForms.length} teacher(s) (Class: ${finalClassName || ''} Section: ${section || ''})`,
        });
        return res.status(201).json({
          message: "Fortnightly Monitor created successfully!",
          forms: validForms,
        });
      } else {
        return res.status(400).json({
          message: "Could not initiate form. None of the selected teachers have a valid email address.",
        });
      }
    }

    return res.status(400).json({
      message: "Please select at least one valid Teacher to initiate the form.",
    });
  } catch (error) {
    console.error("Error creating Fortnightly Monitor:", error);
    res
      .status(500)
      .json({ message: "Error creating Fortnightly Monitor.", error });
  }
};

// ── Shared Helper for Server-Side Filtering, Pagination (limit/skip) & Count ───
const buildFormOneQueryAndPaginate = async (req, baseCondition = {}) => {
  const queryFilter = { ...baseCondition };

  // 1. Session date filter
  if (req.sessionDateFilter) {
    queryFilter.createdAt = req.sessionDateFilter;
  }

  // 2. Class filter
  if (req.query.className) {
    const classNames = req.query.className
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (classNames.length > 0) {
      const matchingClasses = await ClassDetails.find(
        { className: { $in: classNames } },
        "_id"
      ).lean();
      const matchingIds = matchingClasses.map((c) => c._id.toString());
      queryFilter.className = {
        $in: [...classNames, ...matchingIds],
      };
    }
  }

  // 3. Section filter
  if (req.query.section) {
    const sections = req.query.section
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (sections.length > 0) {
      queryFilter.section = { $in: sections };
    }
  }

  // 4. Date filter
  if (req.query.date || req.query.observationDate) {
    const d = new Date(req.query.date || req.query.observationDate);
    if (!isNaN(d.getTime())) {
      const startOfDay = new Date(d);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(d);
      endOfDay.setHours(23, 59, 59, 999);
      queryFilter.date = {
        $gte: startOfDay,
        $lte: endOfDay,
      };
    }
  }

  // 5. Completion filters
  if (
    req.query.isTeacherComplete !== undefined &&
    req.query.isTeacherComplete !== null &&
    req.query.isTeacherComplete !== ""
  ) {
    queryFilter.isTeacherComplete = String(req.query.isTeacherComplete) === "true";
  }
  if (
    req.query.isCoordinatorComplete !== undefined &&
    req.query.isCoordinatorComplete !== null &&
    req.query.isCoordinatorComplete !== ""
  ) {
    queryFilter.isCoordinatorComplete = String(req.query.isCoordinatorComplete) === "true";
  }

  // 6. Person & Name search
  const andConditions = [];

  if (req.query.teacherName) {
    const terms = req.query.teacherName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (terms.length > 0) {
      const userConditions = terms.map((term) => ({
        name: { $regex: escapeRegex(term), $options: "i" },
      }));
      const matchedUsers = await User.find({ $or: userConditions }, "_id").lean();
      const matchedIds = matchedUsers.map((u) => u._id);
      andConditions.push({ teacherID: { $in: matchedIds } });
    }
  }

  if (req.query.observerName) {
    const terms = req.query.observerName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (terms.length > 0) {
      const userConditions = terms.map((term) => ({
        name: { $regex: escapeRegex(term), $options: "i" },
      }));
      const matchedUsers = await User.find({ $or: userConditions }, "_id").lean();
      const matchedIds = matchedUsers.map((u) => u._id);
      andConditions.push({
        $or: [
          { userId: { $in: matchedIds } },
          { coordinatorID: { $in: matchedIds } },
        ],
      });
    }
  }

  const search = req.query.search || req.query.searchName || req.query.personName;
  if (search) {
    const searchTerms = search
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (searchTerms.length > 0) {
      const userConditions = searchTerms.map((term) => ({
        name: { $regex: escapeRegex(term), $options: "i" },
      }));
      const matchedUsers = await User.find(
        { $or: userConditions },
        "_id"
      ).lean();
      const matchedIds = matchedUsers.map((u) => u._id);

      andConditions.push({
        $or: [
          { teacherID: { $in: matchedIds } },
          { coordinatorID: { $in: matchedIds } },
          { userId: { $in: matchedIds } },
        ],
      });
    }
  }

  if (andConditions.length > 0) {
    if (queryFilter.$and) {
      queryFilter.$and.push(...andConditions);
    } else if (queryFilter.$or) {
      queryFilter.$and = [{ $or: queryFilter.$or }, ...andConditions];
      delete queryFilter.$or;
    } else {
      queryFilter.$and = andConditions;
    }
  }

  // 7. Pagination params (limit & skip)
  const isAll =
    req.query.limit === "all" ||
    req.query.all === "true" ||
    parseInt(req.query.limit, 10) >= 99999;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = isAll ? 0 : Math.max(1, parseInt(req.query.limit, 10) || 10);
  const skip = isAll
    ? 0
    : req.query.skip !== undefined
    ? Math.max(0, parseInt(req.query.skip, 10))
    : (page - 1) * limit;

  const totalCount = await Form1.countDocuments(queryFilter);

  // Parse sorting params
  const { parseSortParams } = require("../utils/sortHelper");
  const form1SortMap = {
    date: "date",
    observationDate: "date",
    className: "className",
    section: "section",
    personName: "teacherID",
    teacherName: "teacherID",
    observerName: "coordinatorID",
    isTeacherComplete: "isTeacherComplete",
    isCoordinatorComplete: "isCoordinatorComplete",
    totalScores: "observerForm.totalScore",
    totalScore: "observerForm.totalScore",
    createdAt: "createdAt",
  };
  const sortCriteria = parseSortParams(req.query, form1SortMap, { date: -1, createdAt: -1 });

  let dbQuery = Form1.find(queryFilter)
    .sort(sortCriteria)
    .populate({
      path: "teacherID",
      select: "-password -mobile -employeeId -customId",
    })
    .populate({
      path: "userId",
      select: "-password -mobile -employeeId -customId",
    })
    .populate({
      path: "coordinatorID",
      select: "-password -mobile -employeeId -customId",
    });

  if (!isAll && limit > 0) {
    dbQuery = dbQuery.skip(skip).limit(limit);
  }

  const forms = await dbQuery.lean();

  try {
    const classDetailsList = await ClassDetails.find({}).lean();
    const classMap = {};
    classDetailsList.forEach((c) => {
      if (c?._id) classMap[c._id.toString()] = c.className;
    });

    forms.forEach((form) => {
      if (form.className && classMap[form.className.toString()]) {
        form.className = classMap[form.className.toString()];
      }
    });
  } catch (e) {
    console.error("Error resolving class names in Form 1:", e);
  }

  let filterOptions = { classes: [], sections: [] };
  try {
    const allClasses = await ClassDetails.find({}, "className").lean();
    const distinctSections = await Form1.distinct("section", {
      section: { $ne: null },
    });
    filterOptions = {
      classes: allClasses.map((c) => c.className).filter(Boolean),
      sections: distinctSections.filter(Boolean),
    };
  } catch (e) {
    // ignore
  }

  return {
    data: forms,
    pagination: {
      total: totalCount,
      page: isAll ? 1 : page,
      limit: isAll ? totalCount : limit,
      skip: isAll ? 0 : skip,
      totalPages: isAll ? 1 : Math.ceil(totalCount / (limit || 1)),
    },
    filterOptions,
  };
};

exports.getuserForm = async (req, res) => {
  const userId = req?.user?.id;
  if (!userId) {
    return res.status(403).json({ message: "You do not have permission." });
  }
  try {
    const baseCondition = {
      $or: [
        { teacherID: userId },
        { userId, isObserverInitiation: { $ne: true } },
      ],
    };
    const scopeFilter = await buildMongoScopeFilter(
      req.permissionScope || "own",
      req.user,
      DOC_OWNER_FIELDS.fortnightly
    );
    const result = await buildFormOneQueryAndPaginate(
      req,
      mergeMongoFilters(baseCondition, scopeFilter)
    );
    res.status(200).json({ success: true, Combined: result.data, ...result });
  } catch (err) {
    console.error("Error in getuserForm:", err);
    res.status(400).send(err);
  }
};

exports.GetObseverForm1 = async (req, res) => {
  const userId = req?.user?.id;
  if (!userId) {
    return res.status(403).json({ message: "You do not have permission." });
  }
  try {
    const baseCondition = {
      $or: [
        { coordinatorID: userId },
        { userId, isObserverInitiation: true },
      ],
    };
    const scopeFilter = await buildMongoScopeFilter(
      req.permissionScope || "own",
      req.user,
      DOC_OWNER_FIELDS.fortnightly
    );
    const result = await buildFormOneQueryAndPaginate(
      req,
      mergeMongoFilters(baseCondition, scopeFilter)
    );
    res.status(200).json({ success: true, Combined: result.data, ...result });
  } catch (error) {
    console.error("Error Getting Fortnightly Monitor Observer Forms:", error);
    res.status(500).json({ message: "Error Getting Fortnightly Monitor.", error });
  }
};

exports.getUserForm = exports.getuserForm;
exports.GetObserverForm01 = exports.GetObseverForm1;

exports.getSingleuserForm = async (req, res) => {
  const formId = req?.params.id;
  try {
    if (!isValidObjectId(formId)) {
      return res.status(404).json({ message: "Form not found" });
    }
    const data = await Form1.findById(formId)
      .populate("teacherID", "-password") // Exclude password field
      .populate("coordinatorID", "-password") // Exclude password field
      .populate("userId", "-password"); // Exclude password field
    if (!data) {
      return res.status(404).json({ message: "Form not found" });
    }
    const allowed = await hasRecordScopeAccess(
      data,
      req.permissionScope || "all",
      req.user,
      DOC_OWNER_FIELDS.fortnightly
    );
    if (!allowed) {
      return res.status(403).json({ message: "You do not have permission to view this form." });
    }
    res.status(200).send(data);
  } catch (err) {
    res.status(400).send(err);
  }
};

//jab teacher and observer dono  form 1 ko fill karta hai jab obverser init kya uske bad

exports.FormFill = async (req, res) => {
  const formId = req.params.id;
  try {
    if (!isValidObjectId(formId)) {
      return res.status(400).json({ message: "Invalid Form ID" });
    }
    const data = await Form1.findById(formId);
    if (!data) {
      return res.status(404).json({ message: "Form not found" });
    }
    const allowed = await hasRecordScopeAccess(
      data,
      req.permissionScope || "all",
      req.user,
      DOC_OWNER_FIELDS.fortnightly
    );
    if (!allowed) {
      return res.status(403).json({ message: "You do not have permission to update this form." });
    }
    const {
      isCoordinatorComplete,
      isTeacherComplete,
      observerForm,
      teacherForm,
      className,
      date,
      Section,
    } = req.body;

    let FindClass = null;
    if (className && mongoose.Types.ObjectId.isValid(className)) {
      FindClass = await ClassDetails.findById(className);
    }

    // if (!isCoordinatorComplete && !isTeacherComplete && !data?.isObserverInitiation && (!className || !date || !Section)) {
    //   res.status(400).json({
    //     message: 'All fields are required',
    //   });
    // }

    // Check if the formId is provided
    if (!formId) {
      return res.status(400).json({
        message: "Form ID is required",
      });
    }

    // Create an object to store the updates
    let updateData = {};
    const isDraft = req.body.isDraft !== undefined ? req.body.isDraft : (!isCoordinatorComplete && !isTeacherComplete);
    const currentStep = req.body.currentStep !== undefined ? req.body.currentStep : (data?.currentStep || 0);

    if (isCoordinatorComplete) {
      if (!isObserverOrAdmin(req.user)) {
        return res.status(403).json({
          message: "Only Observer or Superadmin can mark coordinator evaluation complete.",
        });
      }
      const { merged: mergedObserver, answeredCount } = mergeForm1Section(data?.observerForm, observerForm);
      if (answeredCount === 0) {
        return res.status(400).json({
          message: "Cannot mark observer evaluation complete without answered questions.",
        });
      }
      updateData = {
        isCoordinatorComplete,
        isDraft: false,
        currentStep: 3,
        ObserverSubmissionDate: new Date(),
        observerForm: mergedObserver,
      };
    } else if (isTeacherComplete) {
      const { merged: mergedTeacher, answeredCount } = mergeForm1Section(data?.teacherForm, teacherForm);
      if (answeredCount === 0) {
        return res.status(400).json({
          message: "Cannot mark teacher evaluation complete without answered questions.",
        });
      }
      updateData = {
        isTeacherComplete,
        isDraft: false,
        currentStep: 0, // Reset to 0 for observer who evaluates next
        TeacherSubmissionDate: new Date(),
        teacherForm: mergedTeacher,
        className: FindClass?.className || className || data?.className,
        date: date || data?.date,
        section: Section || data?.section,
      };
    } else {
      // Ignore stale in-flight draft writes if the submitting section is already finalized
      const observerAlreadyDone = Boolean(observerForm && data?.isCoordinatorComplete);
      const teacherAlreadyDone = Boolean(teacherForm && data?.isTeacherComplete);
      if (observerAlreadyDone || teacherAlreadyDone || (data?.isCoordinatorComplete && data?.isTeacherComplete)) {
        return res.status(200).json({
          message: "Form already finalized; stale draft ignored.",
          form: data,
        });
      }

      // Step-by-step draft persistence with non-destructive merge
      updateData = {
        isDraft: true,
        currentStep,
        ...(observerForm ? { observerForm: mergeForm1Section(data?.observerForm, observerForm).merged } : {}),
        ...(teacherForm ? { teacherForm: mergeForm1Section(data?.teacherForm, teacherForm).merged } : {}),
        ...(className || FindClass ? { className: FindClass?.className || className } : {}),
        ...(date ? { date } : {}),
        ...(Section ? { section: Section } : {}),
      };
    }

    // Update the form based on the formId
    const formDiff = calculateDiff(data, updateData);
    const updatedForm = await Form1.findByIdAndUpdate(formId, updateData, {
      new: true,
    }).populate("teacherID coordinatorID userId");

    // If no form was found, return a 404 error
    if (!updatedForm) {
      return res.status(404).json({
        message: "Form not found",
      });
    }

    recordAuditLog({
      req,
      action: 'UPDATE',
      module: 'Fortnightly Monitor',
      targetId: formId,
      details: `Updated Fortnightly Monitor form (ID: ${formId})`,
      changes: formDiff,
    });
    const recipientEmail =
      updatedForm?.userId?.email || updatedForm?.userId?.email;
    const recipientName =
      updatedForm?.userId?.name || updatedForm?.userId?.name;

    if (isCoordinatorComplete && updatedForm?.isCoordinatorComplete) {
      const route = `/fortnightly-monitor/report/${updatedForm?._id}`;
      const targetEmail = updatedForm?.teacherID?.email || updatedForm?.userId?.email;
      if (targetEmail) {
        const emailData = formCompletedEmail({
          recipientName: updatedForm?.teacherID?.name || updatedForm?.userId?.name,
          completorName: updatedForm?.coordinatorID?.name || updatedForm?.userId?.name,
          formTitle: "Fortnightly Monitor",
          formRoute: route,
          role: "Observer",
        });
        sendEmail(targetEmail, emailData.subject, emailData.html).catch((emailErr) =>
          console.error("Email send error (observer completion):", emailErr)
        );
      }
    }

    if (isTeacherComplete && updatedForm?.isTeacherComplete) {
      const route = `/fortnightly-monitor/create/${updatedForm?._id}`;
      const teacherDisplayName =
        updatedForm?.teacherID?.name || updatedForm?.userId?.name || "Teacher";
      const observerReceiverId =
        updatedForm?.coordinatorID?._id || updatedForm?.userId?._id;
      const notifications = new Notification({
        title: `${teacherDisplayName} has completed the form — now it's your turn!`,
        route,
        reciverId: observerReceiverId,
        date: new Date(),
        status: "unSeen",
      });
      await notifications.save().catch((notifErr) =>
        console.error("Notification save error:", notifErr)
      );

      const targetEmail = updatedForm?.coordinatorID?.email || updatedForm?.userId?.email;
      if (targetEmail) {
        const emailData = formCompletedEmail({
          recipientName: updatedForm?.coordinatorID?.name || updatedForm?.userId?.name,
          completorName: teacherDisplayName,
          formTitle: "Fortnightly Monitor",
          formRoute: route,
          role: "Teacher",
        });
        sendEmail(targetEmail, emailData.subject, emailData.html).catch((emailErr) =>
          console.error("Email send error (teacher completion):", emailErr)
        );
      }
    }

    const userId = updatedForm?.userId?._id;
    const teacherId = updatedForm?.teacherID?._id;

    const updateOrCreateActivity = async (userId, message) => {
      if (!userId) {
        console.log("No userId found, skipping activity creation.");
        return;
      }

      try {
        const existingActivity = await activity.findOne({
          userId,
          "form1.router": `fortnightly-monitor/create/${updatedForm?._id}`,
        });

        if (existingActivity && existingActivity.form1.message === message) {
          console.log(
            `Activity with the same message already exists for User ID: ${userId}. Skipping.`,
          );
        } else {
          await activity.create({
            userId,
            form1: {
              message,
              router: `fortnightly-monitor/create/${updatedForm?._id}`,
            },
            title: "Fortnightly Monitor",
          });
        }
      } catch (error) {
        console.error("Error saving activity:", error);
      }
    };
    (async () => {
      if (isCoordinatorComplete && updatedForm?.isCoordinatorComplete) {
        await updateOrCreateActivity(
          userId,
          "Observer has completed the form. Please review.",
        );
      }
      if (isTeacherComplete && updatedForm?.isTeacherComplete) {
        await updateOrCreateActivity(
          teacherId,
          "Teacher has completed the form. Please review.",
        );
      }
    })();

    // Send a success response with the updated form
    res.status(200).json({
      message: "Form updated successfully!",
      form: updatedForm,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: "Error updating the form.",
      error: error.message,
    });
  }
};

// 5. Get Forms to Display on Observer's Dashboard
exports.getObserverDashboard = async (req, res) => {
  const { observerID, TeacherID } = req.body;
  try {
    const queryFilter = req.sessionDateFilter ? { createdAt: req.sessionDateFilter } : {};
    let forms;
    if (observerID) {
      forms = await Form1.find({
        isCoordinatorComplete: false,
        coordinatorID: observerID,
        ...queryFilter,
      })
        .populate("teacherID", "-password") // Exclude password field
        .populate("coordinatorID", "-password") // Exclude password field
        .populate("userId", "-password"); // Exclude password field
    } else if (TeacherID) {
      forms = await Form1.find({
        isTeacherComplete: false,
        teacherID: TeacherID,
        ...queryFilter,
      })
        .populate("teacherID", "-password") // Exclude password field
        .populate("coordinatorID", "-password") // Exclude password field
        .populate("userId", "-password"); // Exclude password field
    }

    if (forms?.length === 0) {
      return res.status(404).json({
        message: "No Fortnightly Monitor Forms available for filling.",
      });
    }

    res.status(200).json({ forms });
  } catch (error) {
    console.error("Error fetching dashboard data for observer:", error);
    res.status(500).json({ message: "Error fetching dashboard data.", error });
  }
};

exports.GetFormOneAdmin = async (req, res) => {
  const userId = req?.user?.id;
  if (!userId) {
    return res.status(403).json({ message: "You do not have permission." });
  }

  try {
    const scopeFilter = await buildMongoScopeFilter(
      req.permissionScope || "all",
      req.user,
      DOC_OWNER_FIELDS.fortnightly
    );
    const result = await buildFormOneQueryAndPaginate(req, scopeFilter);
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error("Error Getting Form One Admin:", error);
    res.status(500).json({ message: "Error Getting Form One.", error });
  }
};

// exports.RemiderFormOne = async (req, res) => {
//   const userId = req?.user?.id;
//   const formId = req?.params?.id
//   try {
//     const UserDetails = await User.findById(userId);
//     const FormDetails =await Form1.findById(formId);
//     if(!FormDetails){
//       res.status(400).json({message:"Form not found"})
//     }
//     if(UserDetails?.access === "Obserevr"){
//       const subject = 'Reminder: Fortnightly Monitor Form Submission Pending';
//       const body = `
// Dear ${FormDetails?.teacherID?.name || FormDetails?.userId?.name},
// This is a gentle reminder from ${FormDetails?.coordinatorID?.name || FormDetails?.userId?.name} to complete your section of the Fortnightly Monitor form at the earliest.
// Regards,
// The Admin Team

//                       `;

//       await sendEmail((FormDetails?.teacherID?.email || FormDetails?.userId?.email), subject, body);

//       res.status(200).send({success:true})
//     }

//     if(UserDetails?.access === "Teacher"){
//       const subject = 'Reminder: Fortnightly Monitor Form Submission Pending';
//       const body = `
// Dear ${FormDetails?.coordinatorID?.name || FormDetails?.userId?.name},
// This is a gentle reminder from  ${FormDetails?.teacherID?.name || FormDetails?.userId?.name} to complete your section of the Fortnightly Monitor form at the earliest.
// Regards,
// The Admin Team
//                       `;

//       await sendEmail((FormDetails?.coordinatorID?.email || FormDetails?.userId?.email), subject, body);
//       res.status(200).send({success:true})
//     }
//   } catch (error) {
//     res.status(200).send({message: error.message})
//   }
// }

exports.ReminderFormOne = async (req, res) => {
  try {
    const userId = req?.user?.id;
    const formId = req?.params?.id;

    const [UserDetails, FormDetails] = await Promise.all([
      User.findById(userId),
      Form1.findById(formId)
        .populate({
          path: "teacherID",
          select: "-password -mobile -employeeId -customId",
        })
        .populate({
          path: "userId",
          select: "-password -mobile -employeeId -customId",
        })
        .populate({
          path: "coordinatorID",
          select: "-password -mobile -employeeId -customId",
        }),
    ]);

    if (!FormDetails) {
      return res.status(400).json({ message: "Form not found" });
    }

    const accessRole = UserDetails?.access;
    if (!["Observer", "Teacher"].includes(accessRole)) {
      return res.status(403).json({ message: "Unauthorized access" });
    }

    const isObserver = accessRole === "Observer";
    const sender = isObserver
      ? FormDetails?.coordinatorID?.name || FormDetails?.userId?.name
      : FormDetails?.teacherID?.name || FormDetails?.userId?.name;
    const receiverName = isObserver
      ? FormDetails?.teacherID?.name || FormDetails?.userId?.name
      : FormDetails?.coordinatorID?.name || FormDetails?.userId?.name;
    const receiverEmail = isObserver
      ? FormDetails?.teacherID?.email || FormDetails?.userId?.email
      : FormDetails?.coordinatorID?.email || FormDetails?.userId?.email;

    const route = `fortnightly-monitor/create/${FormDetails?._id}`;
    const emailData = reminderEmail({
      recipientName: receiverName,
      senderName: sender,
      formTitle: "Fortnightly Monitor",
      formRoute: route,
    });
    await sendEmail(receiverEmail, emailData.subject, emailData.html);

    recordAuditLog({
      req,
      action: 'REMINDER',
      module: 'Fortnightly Monitor',
      targetId: String(formId),
      details: `Sent reminder to ${receiverName} (${receiverEmail}) from ${sender}`,
      changes: [
        { field: 'receiverEmail', oldValue: null, newValue: receiverEmail },
        { field: 'formRoute', oldValue: null, newValue: route },
      ],
    });

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Error sending reminder:", error);
    return res
      .status(500)
      .json({ message: "Internal Server Error", error: error.message });
  }
};

exports.deleteFormOne = async (req, res) => {
  const formId = req.params.id;
  try {
    const existingForm = await Form1.findById(formId).lean();
    if (!existingForm) {
      return res.status(404).json({ message: "Form not found." });
    }
    const allowed = await hasRecordScopeAccess(
      existingForm,
      req.permissionScope || "all",
      req.user,
      DOC_OWNER_FIELDS.fortnightly
    );
    if (!allowed) {
      return res.status(403).json({ success: false, code: "PERMISSION_DENIED", message: "You do not have permission scope to delete this form." });
    }
    const deletedForm = await Form1.findByIdAndDelete(formId);
    if (!deletedForm) {
      return res.status(404).json({ message: "Form not found." });
    }
    recordAuditLog({
      req,
      action: 'DELETE',
      module: 'Fortnightly Monitor',
      targetId: formId,
      details: `Deleted Fortnightly Monitor form (ID: ${formId})`,
    });
    res.status(200).json({ message: "Form deleted successfully.", success: true });
  } catch (error) {
    console.error("Error deleting form:", error);
    res.status(500).json({ message: "Error deleting form.", error: error.message });
  }
};

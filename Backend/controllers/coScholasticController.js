const { createNotification } = require('../config/notify');
const ClassDetails = require('../models/ClassDetails');
const CoScholastic = require('../models/CoScholastic');
const notification = require('../models/notification');
const User = require('../models/User');
const sendEmail = require('../utils/emailService');
const { formInitiatedEmail, formCompletedEmail, reminderEmail } = require('../utils/emailTemplates');
const { recordAuditLog, calculateDiff } = require('../utils/auditLogger');
const { escapeRegex, isValidObjectId, isObserverOrAdmin } = require('../utils/securityHelpers');
const {
    DOC_OWNER_FIELDS,
    buildMongoScopeFilter,
    hasRecordScopeAccess,
    hasReflectionAccess,
    mergeMongoFilters,
} = require('../utils/permissionScope');

exports.createForm = async (req, res) => {
    const {
        NameoftheVisitingTeacher,
        DateOfObservation,
        className,
        Section,
        Subject,
        Topic,
        classroomManagement,
        planningAndExecution,
        studentEngagement,
        instructionAndFacilitation,
        totalScores,
        scoreOutof,
        percentageScore,
        Grade,
        NumberofParametersNotApplicable,
        isObserverCompleted,
        ObserverFeedback,
        isDraft,
        currentStep,
    } = req.body;
    const userId = req?.user?.id;

    try {
        const user = await User.findById(userId, "-password -mobile -employeeId -customId");

        const isObserverOrAdmin = user && (user.access === "Observer" || user.isDualRole || user.access === "SuperAdmin" || user.access === "Superadmin");
        if (!isObserverOrAdmin) {
            return res.status(403).json({ message: "You do not have permission to create this form." });
        }

        if (!NameoftheVisitingTeacher) {
            return res.status(400).json({ message: "Name of the Visiting Teacher is required." });
        }

        if (NameoftheVisitingTeacher.toString() === userId.toString()) {
            return res.status(400).json({ message: "An observer cannot observe or evaluate themselves." });
        }

        let resolvedClassName = className;
        if (className) {
            const classData = await ClassDetails.findById(className);
            if (classData) {
                resolvedClassName = classData.className;
            }
        }
        if (!resolvedClassName) {
            return res.status(400).json({ success: false, message: "Class and Section is Required!" });
        }

        const isDraftSave = isDraft === true;
        const newForm = new CoScholastic({
            createdBy: userId,
            isDraft: isDraftSave,
            currentStep: currentStep !== undefined ? currentStep : 0,
            isObserverCompleted: isDraftSave ? false : (isObserverCompleted !== undefined ? isObserverCompleted : (ObserverFeedback ? true : false)),
            ObserverFeedback: ObserverFeedback || [],
            isTeacherCompletes: false,
            grenralDetails: {
                NameoftheVisitingTeacher,
                DateOfObservation: DateOfObservation || new Date(),
                className: resolvedClassName,
                Section,
                Subject,
                Topic,
            },
            classroomManagement,
            planningAndExecution,
            studentEngagement,
            instructionAndFacilitation,
            totalScores,
            scoreOutof,
            percentageScore,
            Grade,
            NumberofParametersNotApplicable,
        });

        const savedForm = await newForm.save();

        recordAuditLog({
            req,
            action: 'CREATE',
            module: 'Co-Scholastic',
            targetId: savedForm._id,
            details: `${isDraftSave ? 'Saved draft' : 'Created form'} for Class ${resolvedClassName || ''} Section ${Section || ''}`,
        });
        
        // Notify teacher only if finalized and NOT draft
        if (!isDraftSave && newForm.isObserverCompleted) {
            await createNotification({
                title: 'You are invited to fill the Co-Scholastic Classroom Observation',
                route: `/co-scholastic/create/${savedForm._id}`,
                reciverId: NameoftheVisitingTeacher,
            });

            const recipientUser = await User.findById(NameoftheVisitingTeacher);
            const route = `co-scholastic/create/${savedForm._id}`;
            const emailData = formInitiatedEmail({
              recipientName: recipientUser?.name,
              initiatorName: user.name,
              formTitle: "Co-Scholastic Classroom Observation",
              formRoute: route,
              className: resolvedClassName,
              section: Section,
              subject: Subject,
            });
            await sendEmail(recipientUser.email, emailData.subject, emailData.html);
        }

        res.status(201).json({ message: isDraftSave ? "Draft saved successfully" : "Form created successfully", form: savedForm, status: true });
    } catch (error) {
        console.error("Error creating Co-Scholastic Form:", error);
        res.status(500).json({ message: "Error creating Co-Scholastic Form.", status: false, error });
    }
};

exports.editCoScholasticForm = async (req, res) => {
    const {
        NameoftheVisitingTeacher,
        DateOfObservation,
        className,
        Section,
        Subject,
        Topic,
        classroomManagement,
        planningAndExecution,
        studentEngagement,
        instructionAndFacilitation,
        totalScores,
        scoreOutof,
        percentageScore,
        Grade,
        NumberofParametersNotApplicable,
        isObserverCompleted,
        ObserverFeedback,
        isDraft,
        currentStep,
    } = req.body;
    const userId = req?.user?.id;
    const formId = req.params.id;

    try {
        const form = await CoScholastic.findById(formId);
        if (!form) {
            return res.status(404).json({ message: "Form does not exist." });
        }

        const allowed = await hasRecordScopeAccess(
            form,
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.coScholastic
        );
        if (!allowed) {
            return res.status(403).json({ message: "You do not have permission to edit this form." });
        }

        const isDraftSave = isDraft === true;
        const UpdateValue = {};

        if (NameoftheVisitingTeacher) UpdateValue["grenralDetails.NameoftheVisitingTeacher"] = NameoftheVisitingTeacher;
        if (DateOfObservation) UpdateValue["grenralDetails.DateOfObservation"] = DateOfObservation;
        if (className) {
            const classData = await ClassDetails.findById(className);
            UpdateValue["grenralDetails.className"] = classData ? classData.className : className;
        }
        if (Section) UpdateValue["grenralDetails.Section"] = Section;
        if (Subject) UpdateValue["grenralDetails.Subject"] = Subject;
        if (Topic) UpdateValue["grenralDetails.Topic"] = Topic;
        if (classroomManagement) UpdateValue.classroomManagement = classroomManagement;
        if (planningAndExecution) UpdateValue.planningAndExecution = planningAndExecution;
        if (studentEngagement) UpdateValue.studentEngagement = studentEngagement;
        if (instructionAndFacilitation) UpdateValue.instructionAndFacilitation = instructionAndFacilitation;
        if (totalScores) UpdateValue.totalScores = totalScores;
        if (scoreOutof) UpdateValue.scoreOutof = scoreOutof;
        if (percentageScore) UpdateValue.percentageScore = percentageScore;
        if (Grade) UpdateValue.Grade = Grade;
        if (NumberofParametersNotApplicable !== undefined) UpdateValue.NumberofParametersNotApplicable = NumberofParametersNotApplicable;
        if (ObserverFeedback) {
            UpdateValue.ObserverFeedback = ObserverFeedback;
        }

        UpdateValue.isDraft = isDraftSave;
        if (currentStep !== undefined) {
            UpdateValue.currentStep = currentStep;
        }
        UpdateValue.isObserverCompleted = isDraftSave ? false : (isObserverCompleted !== undefined ? isObserverCompleted : true);

        const existingForm = await CoScholastic.findById(formId);
        const formDiff = calculateDiff(existingForm, UpdateValue);
        const updatedForm = await CoScholastic.findByIdAndUpdate(formId, UpdateValue, { new: true })
            .populate('grenralDetails.NameoftheVisitingTeacher', 'name email');

        recordAuditLog({
            req,
            action: 'UPDATE',
            module: 'Co-Scholastic',
            targetId: formId,
            details: `Updated Co-Scholastic form (ID: ${formId})`,
            changes: formDiff,
        });

        // Notify the teacher only if observer completed the form and it is NOT a draft
        const teacher = updatedForm?.grenralDetails?.NameoftheVisitingTeacher;
        if (!isDraftSave && UpdateValue.isObserverCompleted && teacher?.email) {
            const actor = userId ? await User.findById(userId).select('name').lean() : null;
            const completorName = actor?.name || req.user?.name || "Observer";
            const route = `co-scholastic/create/${formId}`;
            const emailData = formCompletedEmail({
                recipientName: teacher.name,
                completorName,
                formTitle: "Co-Scholastic Classroom Observation",
                formRoute: route,
                role: "Observer",
            });
            sendEmail(teacher.email, emailData.subject, emailData.html).catch(e =>
                console.error("Email error (editCoScholasticForm):", e)
            );
        }

        res.status(200).json({
            message: isDraftSave ? 'Draft saved successfully!' : 'Form updated successfully!',
            success: true,
            status: true,
            form: updatedForm,
            updatedForm,
        });

    } catch (error) {
        res.status(500).send(error.message);
    }
};

exports.getSignleForm = async (req, res) => {
    const FormID = req?.params?.id;
    try {
        if (!isValidObjectId(FormID)) {
            return res.status(404).json({ message: "Form not found." });
        }
        const Form = await CoScholastic.findById(FormID)
            .populate({ path: 'createdBy', select: '-password -mobile -employeeId -customId' })
            .populate({ path: 'grenralDetails.NameoftheVisitingTeacher', select: '-password -mobile -employeeId -customId' });

        if (!Form?._id) {
            return res.status(404).json({ message: "Form not found." });
        }
        const allowed = await hasRecordScopeAccess(
            Form,
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.coScholastic
        );
        if (!allowed) {
            return res.status(403).json({ message: "You do not have permission." });
        }
        res.status(200).send(Form)
    } catch (error) {
        res.status(500).json({ message: "Error Getting Form.", error });
    }
}

exports.GetTeahearsForm = async (req, res) => {
    const FormID = req?.params?.id;
    try {
        if (!isValidObjectId(FormID)) {
            return res.status(400).json({ message: "Invalid teacher ID." });
        }
        if (String(FormID) !== String(req.user?.id) && !isObserverOrAdmin(req.user)) {
            return res.status(403).json({ message: "You do not have permission." });
        }
        const Form = await CoScholastic.find({ 'grenralDetails.NameoftheVisitingTeacher': FormID })
            .populate({ path: 'createdBy', select: '-password -mobile -employeeId -customId' })
            .populate({ path: 'grenralDetails.NameoftheVisitingTeacher', select: '-password -mobile -employeeId -customId' })
            .populate({ path: 'grenralDetails.className' });

        res.status(200).send(Form)
    } catch (error) {
        res.status(500).json({ message: "Error Getting Form.", error });
    }
}

// ── Shared Helper for Server-Side Filtering, Pagination (limit/skip) & Count ───
const buildCoScholasticQueryAndPaginate = async (req, baseCondition = {}) => {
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
      queryFilter["grenralDetails.className"] = {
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
      queryFilter["grenralDetails.Section"] = { $in: sections };
    }
  }

  // 4. Subject filter
  if (req.query.subject) {
    const subjects = req.query.subject
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (subjects.length > 0) {
      queryFilter["grenralDetails.Subject"] = { $in: subjects };
    }
  }

  // 5. Date of Observation
  if (req.query.date || req.query.observationDate) {
    const d = new Date(req.query.date || req.query.observationDate);
    if (!isNaN(d.getTime())) {
      const startOfDay = new Date(d);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(d);
      endOfDay.setHours(23, 59, 59, 999);
      queryFilter["grenralDetails.DateOfObservation"] = {
        $gte: startOfDay,
        $lte: endOfDay,
      };
    }
  }

  // 6. Boolean completion filters
  if (
    req.query.isTeacherCompletes !== undefined &&
    req.query.isTeacherCompletes !== null &&
    req.query.isTeacherCompletes !== ""
  ) {
    queryFilter.isTeacherCompletes = String(req.query.isTeacherCompletes) === "true";
  }
  if (
    req.query.isObserverCompleted !== undefined &&
    req.query.isObserverCompleted !== null &&
    req.query.isObserverCompleted !== ""
  ) {
    queryFilter.isObserverCompleted = String(req.query.isObserverCompleted) === "true";
  }

  // 7. Person & Name search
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
      andConditions.push({
        $or: [
          { teacherID: { $in: matchedIds } },
          { "grenralDetails.NameoftheVisitingTeacher": { $in: matchedIds } },
          { "grenralDetails.NameoftheTeacher": { $in: matchedIds } },
        ],
      });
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
      andConditions.push({ createdBy: { $in: matchedIds } });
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
          { createdBy: { $in: matchedIds } },
          { "grenralDetails.NameoftheVisitingTeacher": { $in: matchedIds } },
          { "grenralDetails.NameoftheTeacher": { $in: matchedIds } },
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

  // 8. Pagination params (limit & skip)
  const hasPagination =
    req.query.page !== undefined ||
    req.query.limit !== undefined ||
    req.query.skip !== undefined;

  const isAll =
    !hasPagination ||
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

  const totalCount = await CoScholastic.countDocuments(queryFilter);

  // Parse sorting params
  const { parseSortParams } = require("../utils/sortHelper");
  const coScholasticSortMap = {
    observationDate: "grenralDetails.DateOfObservation",
    date: "grenralDetails.DateOfObservation",
    className: "grenralDetails.className",
    section: "grenralDetails.Section",
    subject: "grenralDetails.Subject",
    topic: "grenralDetails.Topic",
    personName: "grenralDetails.NameoftheVisitingTeacher",
    teacherName: "grenralDetails.NameoftheVisitingTeacher",
    observerName: "createdBy",
    totalScores: "totalScores",
    scoreOutof: "scoreOutof",
    percentageScore: "percentageScore",
    Grade: "Grade",
    grade: "Grade",
    isTeacherCompletes: "isTeacherCompletes",
    isObserverCompleted: "isObserverCompleted",
    createdAt: "createdAt",
  };
  const sortCriteria = parseSortParams(req.query, coScholasticSortMap, { createdAt: -1 });

  let dbQuery = CoScholastic.find(queryFilter)
    .sort(sortCriteria)
    .populate({ path: 'teacherID', select: '-password -mobile -employeeId -customId' })
    .populate({ path: 'createdBy', select: '-password -mobile -employeeId -customId' })
    .populate({ path: 'grenralDetails.NameoftheVisitingTeacher', select: '-password -mobile -employeeId -customId' });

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
      const cur = form?.grenralDetails?.className;
      if (cur && classMap[cur.toString()]) {
        form.grenralDetails.className = classMap[cur.toString()];
      }
    });
  } catch (e) {
    console.error("Error resolving class names in CoScholastic:", e);
  }

  let filterOptions = { classes: [], sections: [] };
  try {
    const allClasses = await ClassDetails.find({}, "className").lean();
    const distinctSections = await CoScholastic.distinct("grenralDetails.Section", {
      "grenralDetails.Section": { $ne: null },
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

exports.GetcreatedBy = async (req, res) => {
    const userId = req?.user?.id;
    if (!userId) {
        return res.status(403).json({ message: "You do not have permission." });
    }
    try {
        const scopeFilter = await buildMongoScopeFilter(
            req.permissionScope || "own",
            req.user,
            DOC_OWNER_FIELDS.coScholastic
        );
        const result = await buildCoScholasticQueryAndPaginate(
            req,
            mergeMongoFilters({ createdBy: userId }, scopeFilter)
        );
        res.status(200).json({ success: true, ...result });
    } catch (error) {
        console.error("Error in GetcreatedBy CoScholastic:", error);
        res.status(500).json({ message: "Error Getting Form.", error });
    }
};

exports.GetTeacherForm = async (req, res) => {
    const userId = req?.user?.id;
    if (!userId) {
        return res.status(403).json({ message: "You do not have permission." });
    }
    try {
        const scopeFilter = await buildMongoScopeFilter(
            req.permissionScope || "own",
            req.user,
            DOC_OWNER_FIELDS.coScholastic
        );
        const result = await buildCoScholasticQueryAndPaginate(
            req,
            mergeMongoFilters({ "grenralDetails.NameoftheVisitingTeacher": userId }, scopeFilter)
        );
        res.status(200).json({ success: true, ...result });
    } catch (error) {
        console.error("Error in GetTeacherForm CoScholastic:", error);
        res.status(500).json({ message: "Error Getting Form.", error });
    }
};

exports.TeacherContinueForm = async (req, res) => {
    const FormID = req?.params?.id;
    const { TeacherFeedback, isTeacherCompletes, isDraft, currentStep } = req.body;

    try {
        if (!isValidObjectId(FormID)) {
            return res.status(404).json({ success: false, message: "Form not found." });
        }

        const form = await CoScholastic.findById(FormID)
            .populate('createdBy', 'email name')
            .populate('grenralDetails.NameoftheVisitingTeacher', "email name");

        if (!form) {
            return res.status(404).json({ success: false, message: "Form not found." });
        }

        const allowed = await hasReflectionAccess(
            form,
            req,
            ['grenralDetails.NameoftheVisitingTeacher', 'teacherID', 'userId', 'createdBy']
        );
        if (!allowed) {
            return res.status(403).json({
                success: false,
                code: "PERMISSION_DENIED",
                message: "You do not have permission to submit reflection for this co-scholastic form.",
            });
        }

        const isDraftSave = isDraft === true;
        if (TeacherFeedback !== undefined) form.TeacherFeedback = TeacherFeedback;
        form.isTeacherCompletes = isDraftSave ? false : (isTeacherCompletes ?? form.isTeacherCompletes);
        form.isDraft = isDraftSave;
        if (currentStep !== undefined) form.currentStep = currentStep;

        await form.save();

        if (!isDraftSave && form.isTeacherCompletes && form.createdBy?.email) {
            const route = `co-scholastic/create/${FormID}`;
            const emailData = formCompletedEmail({
              recipientName: form.createdBy.name,
              completorName: form?.grenralDetails?.NameoftheVisitingTeacher?.name || req.user?.name || "Teacher",
              formTitle: "Co-Scholastic Classroom Observation",
              formRoute: route,
              role: "Teacher",
            });
            sendEmail(form.createdBy.email, emailData.subject, emailData.html).catch((e) =>
                console.error("Email error in CoScholastic TeacherContinueForm:", e)
            );
        }

        res.status(200).json({
            success: true,
            message: isDraftSave ? "Draft saved successfully." : "Form Successfully Completed.",
            form,
        });
    } catch (error) {
        console.error("Error in CoScholastic TeacherContinueForm:", error);
        res.status(500).json({ success: false, message: "An error occurred while updating the form.", error });
    }
};

exports.getClassRoomForms = async (req, res) => {
    const userId = req?.user?.id;
    if (!userId) {
        return res.status(403).json({ message: "You do not have permission." });
    }
    try {
        const scopeFilter = await buildMongoScopeFilter(
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.coScholastic
        );
        const result = await buildCoScholasticQueryAndPaginate(req, scopeFilter);
        res.status(200).json({ success: true, ...result });
    } catch (error) {
        console.error("Error in getClassRoomForms CoScholastic:", error);
        res.status(500).send({ error: error, message: "something went wrong" });
    }
};

exports.ReminderForm = async (req, res) => {
    try {
        const userId = req?.user?.id;
        const formId = req?.params?.id;

        const [UserDetails, FormDetails] = await Promise.all([
            User.findById(userId),
            CoScholastic.findById(formId)
                .populate({ path: 'teacherID', select: '-password -mobile -employeeId -customId' })
                .populate({ path: 'createdBy', select: '-password -mobile -employeeId -customId' })
                .populate({ path: 'grenralDetails.NameoftheVisitingTeacher', select: '-password -mobile -employeeId -customId' })
        ]);

        if (!FormDetails) {
            return res.status(400).json({ message: "Form not found" });
        }

        const accessRole = UserDetails?.access;
        if (!["Observer", "Teacher"].includes(accessRole)) {
            return res.status(403).json({ message: "Unauthorized access" });
        }

        const isObserver = accessRole === "Teacher"; 
        const sender = isObserver 
            ? FormDetails?.grenralDetails?.NameoftheVisitingTeacher?.name || FormDetails?.createdBy?.name 
            : FormDetails?.teacherID?.name || FormDetails?.createdBy?.name;

        const receiverName = isObserver 
            ? FormDetails?.teacherID?.name || FormDetails?.createdBy?.name
            : FormDetails?.grenralDetails?.NameoftheVisitingTeacher?.name || FormDetails?.createdBy?.name;

        let receiverEmail = isObserver 
            ? FormDetails?.teacherID?.email || FormDetails?.createdBy?.email
            : FormDetails?.grenralDetails?.NameoftheVisitingTeacher?.email || FormDetails?.createdBy?.email;

        if (!receiverEmail) {
            return res.status(400).json({ message: "Recipient email not found" });
        }

        const route = `co-scholastic/create/${FormDetails?._id}`;
        const emailData = reminderEmail({
          recipientName: receiverName,
          senderName: sender,
          formTitle: "Co-Scholastic Classroom Observation",
          formRoute: route,
        });
        await sendEmail(receiverEmail, emailData.subject, emailData.html);

        recordAuditLog({
            req,
            action: 'REMINDER',
            module: 'Co-Scholastic Classroom Observation',
            targetId: String(FormDetails?._id),
            details: `Sent reminder to ${receiverName} (${receiverEmail}) from ${sender}`,
            changes: [
                { field: 'receiverEmail', oldValue: null, newValue: receiverEmail },
                { field: 'formRoute', oldValue: null, newValue: route },
            ],
        });

        return res.status(200).json({ success: true, message: "Reminder sent successfully." });

    } catch (error) {
        res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
};

exports.deleteForm = async (req, res) => {
    const formId = req.params.id;
    try {
        const existingForm = await CoScholastic.findById(formId).lean();
        if (!existingForm) {
            return res.status(404).json({ message: "Form not found." });
        }
        const allowed = await hasRecordScopeAccess(
            existingForm,
            req.permissionScope || "all",
            req.user,
            DOC_OWNER_FIELDS.coScholastic
        );
        if (!allowed) {
            return res.status(403).json({ success: false, code: "PERMISSION_DENIED", message: "You do not have permission scope to delete this form." });
        }
        const deletedForm = await CoScholastic.findByIdAndDelete(formId);
        if (!deletedForm) {
            return res.status(404).json({ message: "Form not found." });
        }
        recordAuditLog({
            req,
            action: 'DELETE',
            module: 'Co-Scholastic',
            targetId: formId,
            details: `Deleted Co-Scholastic form (ID: ${formId})`,
        });
        res.status(200).json({ message: "Form deleted successfully.", success: true });
    } catch (error) {
        res.status(500).json({ message: "Error deleting form.", error: error.message });
    }
};

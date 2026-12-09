import {
  Button,
  DatePicker,
  Form,
  Input,
  message,
  Radio,
  Select,
  Spin,
} from "../../Components/UI";
import { Box, Flex, Heading, Text, VStack } from "@chakra-ui/react";
import CommonStepper from "../../Components/CommonStepper";
import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams } from "react-router-dom";
import { getCreateClassSection, GetTeacherList } from "../../redux/userSlice";
import { getUserId } from "../../Utils/auth";
import {
  EditUpdateClassForm,
  GetWalkThroughForm,
} from "../../redux/Form/classroomWalkthroughSlice";
import moment from "moment";
import { WALKTHROUGH_QUESTIONS } from "../Forms/FormInside/walkthroughQuestions";
import ChoiceScaleSelector from "../../Components/Forms/ChoiceScaleSelector";
import SchoolFormHeader from "../../Components/Forms/SchoolFormHeader";

const { Option } = Select;
const { TextArea } = Input;

function OB_WalkthroughEdit() {
  const [currStep, setCurrStep] = useState(0);
  const [formData, setFormData] = useState({});
  const [form] = Form.useForm();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const FormId = useParams()?.id;
  const { loading, GetTeachersLists } = useSelector((state) => state?.user);
  const { isLoading, formDataList } = useSelector(
    (state) => state?.walkThroughForm,
  );
  const [newData, setNewData] = useState([]);

  const fetchClassData = async () => {
    try {
      const res = await dispatch(getCreateClassSection());
      if (res?.payload?.success) {
        setNewData(
          res?.payload?.classDetails.sort(
            (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
          ),
        );
      } else {
        message.error("Failed to fetch class data.");
      }
    } catch (error) {
      console.error("Error fetching class data:", error);
      message.error("An error occurred while fetching class data.");
    }
  };

  // Fetching Data
  useEffect(() => {
    if (FormId) {
      dispatch(GetWalkThroughForm(FormId));
      dispatch(GetTeacherList());
      fetchClassData();
    }
  }, [FormId, dispatch]);

  // Set initial values for the form
  useEffect(() => {
    if (formDataList) {
      let matchedClass = null;
      const currentClass = formDataList?.grenralDetails?.className;
      if (currentClass && newData?.length) {
        matchedClass = newData.find(
          (c) => c._id === currentClass || c.className === currentClass
        );
      }
      form.setFieldsValue({
        NameoftheVisitingTeacher:
          formDataList?.grenralDetails?.NameoftheVisitingTeacher?._id ||
          formDataList?.grenralDetails?.NameoftheVisitingTeacher?.id,
        DateOfObservation: formDataList?.grenralDetails?.DateOfObservation
          ? moment(formDataList?.grenralDetails?.DateOfObservation)
          : null,
        className: matchedClass ? matchedClass._id : currentClass,
        Section: formDataList?.grenralDetails?.Section,
        Subject: formDataList?.grenralDetails?.Subject,
        Topic: formDataList?.grenralDetails?.Topic,
        LessonTakenBy: formDataList?.grenralDetails?.LessonTakenBy,
        // Add other fields as necessary
      });
    }
  }, [formDataList, newData]);

  const yesNoNAOptions = useMemo(() => ["1", "2", "3", "4", "N/A"], []);

  const steps = useMemo(
    () => [
      { title: "General Details" },
      { title: "Walkthrough Details" },
      { title: "Final" },
    ],
    [],
  );

  // Dynamic Rendering Helpers
  const renderRadioFormItem = ({ name, label, question, isTextArea }) => (
    <>
      <Form.Item
        name={[...name, "answer"]}
        label={
          <Text as="span" display="inline" fontWeight="600" color="gray.700" fontSize="md">
            {label}
          </Text>
        }
        rules={[{ required: true, message: "Please select an answer!" }]}
      >
        {isTextArea ? (
          <>
            <TextArea rows={4} placeholder="Enter Your Feedback" />
          </>
        ) : (
          <ChoiceScaleSelector options={yesNoNAOptions} size="large" />
        )}
      </Form.Item>
      <Form.Item
        className="hidden"
        hidden
        name={[...name, "question"]}
        initialValue={question}
      >
        <Input />
      </Form.Item>
    </>
  );

  const renderSections = (title, questions, namePrefix) => (
    <Box w="100%" maxW="800px" mx="auto" mb={8}>
      <Heading
        size="md"
        color="brand.primary"
        bg="gray.50"
        p={4}
        borderRadius="lg"
        mb={6}
      >
        {title}
      </Heading>
      <VStack spacing={4} align="stretch">
        {questions.map((question, index) => (
          <Box
            key={`${namePrefix}${index}`}
            bg="white"
            p={6}
            borderRadius="xl"
            boxShadow="sm"
            borderWidth="1px"
            borderColor="gray.100"
          >
            {renderRadioFormItem({
              name: [namePrefix, index],
              label: question,
              question,
              isTextArea: currStep === 2,
            })}
          </Box>
        ))}
      </VStack>
    </Box>
  );

  const generalDetails = useMemo(
    () => [
      { name: "DateOfObservation", label: "Date of Observation", type: "date" },
      {
        name: "className",
        label: "Class Name / Section",
        type: "select",
        options: newData?.map((item) => ({
          id: item._id,
          name: item.className,
        })),
      },
      {
        name: "Subject",
        label: "Subject",
        type: "select",
        options: ["Math", "Science", "History"],
      },
      { name: "Topic", label: "Topic", type: "input" },
    ],
    [GetTeachersLists, newData],
  );

  const renderGeneralDetails = () => (
    <Box w="100%" maxW="800px" mx="auto" mt={8}>
      <Box
        bg="white"
        p={8}
        borderRadius="2xl"
        boxShadow="sm"
        borderWidth="1px"
        borderColor="gray.100"
      >
        <Heading size="md" mb={6} color="gray.700">
          General Information
        </Heading>
        {generalDetails.map(({ name, label, type, options }) => (
          <Form.Item
            key={name}
            name={name}
            label={
              <Text fontWeight="500" color="gray.700">
                {label}
              </Text>
            }
            rules={[
              {
                required: true,
                message: `Please provide a valid ${label.toLowerCase()}!`,
              },
            ]}
          >
            {type === "select" ? (
              <Select
                size="large"
                showSearch
                optionFilterProp="children"
                filterOption={(input, option) =>
                  (option?.children ?? "").toString().toLowerCase().includes(input.toLowerCase())
                }
                className="general-details-select"
                placeholder={`Select ${label.toLowerCase()}`}
              >
                {options?.map((option) => (
                  <Option
                    key={option?.id || option}
                    value={option?.id || option}
                  >
                    {option?.name || option}
                  </Option>
                ))}
              </Select>
            ) : type === "date" ? (
              <DatePicker
                size="large"
                className="general-details-datepicker w-100"
                placeholder={`Select ${label.toLowerCase()}`}
              />
            ) : (
              <Input
                size="large"
                className="general-details-input"
                placeholder={`Enter ${label.toLowerCase()}`}
              />
            )}
          </Form.Item>
        ))}
      </Box>
    </Box>
  );

  const renderWalkthroughDetails = () => (
    <>
      {renderSections(
        "Essential Agreements",
        [
          "Teacher uses gender-neutral vocabulary and is sensitive to caste/class/gender in society.",
          "Teacher has established classroom rules and procedures, clear to both teacher and learners.",
          "Learners speak only when permitted (control with teacher).",
          "Student misbehavior is addressed promptly to maintain class focus.",
          "Teacher manages support roles well, including responses, praise, and decorum.",
        ],
        "essentialAggrements",
      )}
      {renderSections(
        "Planning and Preparation",
        [
          "Teacher displays extensive and deep knowledge of her discipline.",
          "Teacher's approach is interdisciplinary and contextual.",
          "Learning Outcomes are clear, actionable and permit viable methods of assessment.",
          "Teacher's conduct of the lesson is aligned with the expected Learning Outcomes.",
          "Teacher has adequate audio-visual aids / resources to share with the learners.",
          "Teacher creates opportunities for students to refer to text book, presentations and other required resources.",
          "Timings were managed well throughout the class.",
        ],
        "planingAndPreparation",
      )}

      {renderSections(
        "Classroom Environment",
        [
          "Classroom interactions among the teacher and individual students are highly respectful; active listening is encouraged .",
          "Teacher displays awareness of her students' backgrounds, cultures, skills, knowledge proficiency, interests and special needs.",
          "Teacher ensures that all students receive opportunities to respond to questions.",
          "Student thinking is visible through display of responses and doubts.",
          "Teacher uses positive reinforcement in the form of smileys, stickers and verbal appreciation.",
        ],
        "classRoomEnvironment",
      )}

      {renderSections(
        "Instruction",
        [
          "Appropriate Pre-Read/Pre-Watch was assigned as prior knowledge test.",
          "Teacher's instructions are clear and well paced.",
          "Teacher's instruction is coherent and takes students from surface to deep learning.",
          "Teacher has included BIG Question, Think lines and HOTS to stimulate and challenge student thinking.",
          "Questions/situations posed by the teacher relate to children's real life context or lend to invoking responses from children's experience.",
          "Self and Peer Assessment by students is used to monitor progress.",
          "Activities/Assessment are fully aligned with learning outcomes.",
          "Instruction is differentiated appropriately.",
          "Teacher provides good Feed forward such that it enables student learning.",
          "Teacher recapitulates the lesson /topic and checks for the attainment of the learning outcomes.",
        ],
        "instruction",
      )}
    </>
  );

  const renderFinalDetails = () => (
    <>
      {renderSections(
        "Feedback",
        ["What went well?", "Areas that need work"],
        "ObserverFeedback",
      )}
    </>
  );

  const enrichWithQuestions = (data) => {
    if (!data) return data;
    const enriched = { ...data };
    Object.keys(WALKTHROUGH_QUESTIONS).forEach((key) => {
      if (enriched[key]) {
        const canonical = WALKTHROUGH_QUESTIONS[key];
        const raw = enriched[key];
        const list = Array.isArray(raw) ? raw : Object.values(raw);
        enriched[key] = list.map((item, idx) => ({
          ...(item || {}),
          question: (item && item.question) || canonical[idx] || "",
        }));
      }
    });
    return enriched;
  };

  const saveDraft = async (data, targetStep) => {
    try {
      const enriched = enrichWithQuestions(data);
      let resolvedClassName = enriched.className;
      if (enriched.className && newData?.length) {
        const matched = newData.find(
          (c) => c._id === enriched.className || c.className === enriched.className
        );
        if (matched?.className) {
          resolvedClassName = matched.className;
        }
      }

      await dispatch(
        EditUpdateClassForm({
          id: FormId,
          data: {
            ...enriched,
            className: resolvedClassName,
            isDraft: true,
            currentStep: targetStep !== undefined ? targetStep : currStep,
          },
        })
      );
    } catch (e) {
      console.error("Draft save error:", e);
    }
  };

  const handleNext = () => {
    form
      .validateFields()
      .then(async (values) => {
        const merged = { ...formData, ...values };
        setFormData(merged);
        if (currStep < steps.length - 1) {
          await saveDraft(merged, currStep + 1);
          setCurrStep((prev) => prev + 1);
          window.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          handleSubmit(merged);
        }
      })
      .catch(() => message.error("Please complete all required fields on this step."));
  };

  const handleBack = async () => {
    const currentValues = form.getFieldsValue();
    const merged = { ...formData, ...currentValues };
    setFormData(merged);
    await saveDraft(merged, currStep - 1);
    setCurrStep((prev) => prev - 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (data) => {
    const enriched = enrichWithQuestions(data);
    let resolvedClassName = enriched.className;
    if (enriched.className && newData?.length) {
      const matched = newData.find(
        (c) => c._id === enriched.className || c.className === enriched.className
      );
      if (matched?.className) {
        resolvedClassName = matched.className;
      }
    }

    const payload = {
      id: FormId,
      data: {
        ...enriched,
        className: resolvedClassName,
        isDraft: false,
        isFinalSubmit: true,
        isObserverCompleted: true,
        currentStep: 2,
      },
    };
    const response = await dispatch(EditUpdateClassForm(payload));
    if (response?.payload?.success) {
      message.success(response?.payload?.message || "Form updated successfully!");
      navigate(
        `/classroom-walkthrough/report/${response?.payload?.updatedForm?._id || FormId}`,
      );
    } else {
      message.error(response?.payload?.message || "Error submitting form.");
    }
  };

  return (
    <Box p={{ base: 4, md: 8 }} minH="calc(100vh - 72px)" bg="gray.50">
      <Box maxW="1000px" mx="auto">
        <SchoolFormHeader className="mb-6" />
        <Box
          mb={8}
          bg="white"
          p={6}
          borderRadius="2xl"
          boxShadow="sm"
          borderWidth="1px"
          borderColor="gray.100"
        >
          <CommonStepper steps={steps} current={currStep} />
        </Box>
        <Box>
          <Spin spinning={loading || isLoading}>
            <Form form={form} layout="vertical" initialValues={formDataList}>
              <Box>
                {currStep === 0
                  ? renderGeneralDetails()
                  : currStep === 1
                    ? renderWalkthroughDetails()
                    : renderFinalDetails()}
              </Box>
              <Flex
                mt={8}
                justify="space-between"
                align="center"
                maxW="800px"
                mx="auto"
              >
                {currStep > 0 ? (
                  <Button
                    size="large"
                    onClick={handleBack}
                    style={{ borderRadius: "8px" }}
                  >
                    ← Back
                  </Button>
                ) : (
                  <Box />
                )}
                <Flex gap={3} align="center">
                  <Button
                    size="large"
                    onClick={async () => {
                      const values = form.getFieldsValue();
                      const merged = { ...formData, ...values };
                      setFormData(merged);
                      await saveDraft(merged, currStep);
                      message.success("Draft saved successfully!");
                    }}
                    style={{ borderRadius: "8px" }}
                  >
                    Save Draft
                  </Button>
                  <Button
                    size="large"
                    type="primary"
                    onClick={handleNext}
                    style={{
                      borderRadius: "8px",
                      boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
                      background: "#4A6741",
                      border: "none",
                    }}
                  >
                    {currStep < steps.length - 1
                      ? "Next Step →"
                      : "Submit Walkthrough"}
                  </Button>
                </Flex>
              </Flex>
            </Form>
          </Spin>
        </Box>
      </Box>
    </Box>
  );
}

export default OB_WalkthroughEdit;

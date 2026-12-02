import React, { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useParams, Link } from "react-router-dom";
import { GetSignleUser, UpdateUser } from "../../redux/userSlice"; // Assuming an update action is available
import {
  Card,
  Spin,
  Descriptions,
  Row,
  Col,
  Button as AntdButton,
  Input,
  Select as AntdSelect,
  message,
} from "../../Components/UI";
import { UserRole } from "../../config/config";
import {
  buildUserRolePayload,
  isDualRoleUser,
  normalizeUserAccess,
  sanitizeEmail,
} from "../../Utils/auth";
import {
  Box,
  Flex,
  Heading,
  Text,
  Avatar,
  Badge,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  Stack,
  Divider,
  HStack,
  Tag,
} from "@chakra-ui/react";
import {
  ArrowLeftOutlined,
  EditOutlined,
  SaveOutlined,
  CloseOutlined,
} from "../../Components/UI/Icons";

const UserDetails = () => {
  const [userData, setUserData] = useState(null);
  const [editStatus, setEditStatus] = useState(false);
  const [loading, setLoading] = useState(true);
  const [modifiedData, setModifiedData] = useState({});
  const [errors, setErrors] = useState({});
  const dispatch = useDispatch();
  const { id } = useParams();

  useEffect(() => {
    const fetchUserData = async () => {
      try {
        setLoading(true);
        const res = await dispatch(GetSignleUser(id));
        setUserData(res.payload);
      } catch (error) {
        console.error("Failed to fetch user data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchUserData();
  }, [id, dispatch]);

  const renderEditableField = (label, value, fieldKey, validationRules) => {
    const isEmail = fieldKey === "email";
    return editStatus ? (
      <Input
        type={isEmail ? "email" : undefined}
        name={fieldKey}
        defaultValue={value || ""}
        placeholder={label}
        onBlur={(e) => {
          const val = isEmail ? sanitizeEmail(e.target.value) : e.target.value;
          handleFieldChange(fieldKey, val, validationRules);
        }}
        style={{ width: "100%" }}
      />
    ) : (
      value || "N/A"
    );
  };

  const handleFieldChange = (field, rawValue, validationRules) => {
    const value = field === "email" ? sanitizeEmail(rawValue) : rawValue;
    // Field validation logic
    const error = validateField(value, validationRules);
    setErrors((prevErrors) => ({
      ...prevErrors,
      [field]: error,
    }));

    // Update modified data (and clear Observer-only privileges if role leaves Observer)
    setModifiedData((prevData) => {
      const next = {
        ...prevData,
        [field]: value,
      };
      if (field === "access" && value !== "Observer") {
        next.isDualRole = false;
        next.canAddNotebookComment = false;
      }
      return next;
    });
  };

  const validateField = (value, rules) => {
    if (rules.pattern && !rules.pattern.test(value)) {
      return rules.message;
    }
    if (rules.minLength && value.length < rules.minLength) {
      return rules.message;
    }
    return ""; // No error
  };

  const handleEditClick = () => setEditStatus(true);

  const handleUpdateClick = async () => {
    // Check for errors before updating
    const validationErrors = Object.keys(modifiedData).reduce((acc, field) => {
      const rules = getValidationRules(field);
      const error = validateField(modifiedData[field], rules);
      if (error) acc[field] = error;
      return acc;
    }, {});

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      message.error("Please fix validation errors.");
      return;
    }

    try {
      const normalizedUserAccess = normalizeUserAccess(userData?.access);
      const userHasOTPrivilege =
        normalizedUserAccess === "Observer" && isDualRoleUser(userData);
      const payload = { id, ...modifiedData };
      if (
        payload.access !== undefined ||
        payload.isDualRole !== undefined ||
        payload.canAddNotebookComment !== undefined ||
        userData?.access === "OT"
      ) {
        const rolePayload = buildUserRolePayload({
          access: payload.access !== undefined ? payload.access : normalizedUserAccess,
          isDualRole:
            payload.isDualRole !== undefined ? payload.isDualRole : userHasOTPrivilege,
          canAddNotebookComment:
            payload.canAddNotebookComment !== undefined
              ? payload.canAddNotebookComment
              : userData?.canAddNotebookComment,
        });
        Object.assign(payload, rolePayload);
      }

      await dispatch(UpdateUser(payload));
      message.success("User details updated successfully.");
      setLoading(true);
      const res = await dispatch(GetSignleUser(id));
      setUserData(res.payload);
      setLoading(false);
      setEditStatus(false);
      setModifiedData({});
      setErrors({});
    } catch (error) {
      message.error("Failed to update user details.");
      console.error(error);
    }
  };

  const getValidationRules = (field) => {
    switch (field) {
      case "mobile":
        return {
          pattern: /^[0-9]{10}$/,
          message: "Mobile number must be 10 digits.",
        };
      case "email":
        return {
          pattern: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
          message: "Please enter a valid email address.",
        };
      case "name":
        return {
          minLength: 3,
          message: "Name must be at least 3 characters long.",
        };
      default:
        return {};
    }
  };

  if (loading) {
    return (
      <Flex justify="center" align="center" minH="calc(100vh - 72px)">
        <Spin size="large" />
      </Flex>
    );
  }

  if (!userData) {
    return (
      <Flex justify="center" align="center" minH="calc(100vh - 72px)">
        <Box p={6} bg="white" borderRadius="xl" shadow="sm">
          <Text color="gray.500">User not found or an error occurred.</Text>
        </Box>
      </Flex>
    );
  }

  const normalizedUserAccess = normalizeUserAccess(userData.access);
  const userHasOTPrivilege =
    normalizedUserAccess === "Observer" && isDualRoleUser(userData);
  const currentEditAccess =
    modifiedData.access !== undefined ? modifiedData.access : normalizedUserAccess;
  const currentEditIsDualRole =
    currentEditAccess === "Observer" &&
    (modifiedData.isDualRole !== undefined
      ? modifiedData.isDualRole
      : userHasOTPrivilege);

  const renderRoleSpecificFields = (role) => {
    switch (role) {
      case UserRole[1]: // Coordinator Role
        return (
          <>
            <Descriptions.Item label="Coordinator">
              {renderEditableField(
                "Coordinator",
                userData.coordinator,
                "coordinator",
                {},
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Hod">
              {renderEditableField("Hod", userData.hod, "hod", {})}
            </Descriptions.Item>
          </>
        );
      case UserRole[2]: // Teacher Role
        return (
          <>
            <Descriptions.Item label="Mother Teacher">
              {renderEditableField(
                "Mother Teacher",
                userData.motherTeacher,
                "motherTeacher",
                {},
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Subject Teacher">
              {renderEditableField(
                "Subject Teacher",
                userData.subjectTeacher,
                "subjectTeacher",
                {},
              )}
            </Descriptions.Item>
          </>
        );
      default:
        return null;
    }
  };

  return (
    <Box p={{ base: 4, md: 8 }} minH="calc(100vh - 72px)">
      {/* Breadcrumb & Header */}
      <Flex
        justify="space-between"
        align={{ base: "flex-start", sm: "center" }}
        direction={{ base: "column", sm: "row" }}
        mb={6}
        gap={4}
      >
        <Box>
          <Breadcrumb mb={2} fontSize="sm" color="gray.500">
            <BreadcrumbItem>
              <BreadcrumbLink as={Link} to="/users">
                Users
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbItem isCurrentPage>
              <BreadcrumbLink>{userData.name}</BreadcrumbLink>
            </BreadcrumbItem>
          </Breadcrumb>
          <Heading size="lg" color="gray.800">
            User Profile
          </Heading>
        </Box>
        <HStack>
          {editStatus ? (
            <>
              <AntdButton
                icon={<CloseOutlined />}
                onClick={() => {
                  setEditStatus(false);
                  setModifiedData({});
                  setErrors({});
                }}
                style={{ borderRadius: "8px" }}
              >
                Cancel
              </AntdButton>
              <AntdButton
                type="primary"
                icon={<SaveOutlined />}
                onClick={handleUpdateClick}
                style={{
                  borderRadius: "8px",
                  boxShadow: "0 2px 4px rgba(24,144,255,0.3)",
                }}
              >
                Save Changes
              </AntdButton>
            </>
          ) : (
            <AntdButton
              type="primary"
              icon={<EditOutlined />}
              onClick={handleEditClick}
              style={{
                borderRadius: "8px",
                boxShadow: "0 2px 4px rgba(24,144,255,0.3)",
              }}
            >
              Edit Profile
            </AntdButton>
          )}
        </HStack>
      </Flex>

      {/* Main Card */}
      <Box
        bg="white"
        borderRadius="2xl"
        boxShadow="sm"
        borderWidth="1px"
        borderColor="gray.100"
        overflow="hidden"
      >
        {/* Cover & Avatar */}
        <Box
          h="120px"
          bgGradient="linear(to-r, brand.primary, brand.secondary)"
          position="relative"
        >
          <Box
            position="absolute"
            bottom="-40px"
            left={{ base: "24px", md: "40px" }}
          >
            <Avatar
              size="2xl"
              name={userData.name}
              bg="white"
              color="brand.primary"
              showBorder
              border="4px solid white"
            />
          </Box>
        </Box>

        <Box pt={{ base: 12, md: 12 }} px={{ base: 6, md: 10 }} pb={8}>
          <Flex justify="space-between" align="flex-start" mb={8}>
            <Box>
              <Heading size="lg" color="gray.800" mb={1}>
                {userData.name}
              </Heading>
              <Text color="gray.500" fontSize="md">
                {userData.email} | {userData.employeeId}
              </Text>
            </Box>
            <HStack spacing={2}>
              <Badge
                colorScheme={userData.isActive !== false ? "green" : "red"}
                px={3}
                py={1}
                borderRadius="full"
                fontSize="sm"
              >
                {userData.isActive !== false ? "Active" : "Inactive"}
              </Badge>
              <Badge
                colorScheme={
                  normalizedUserAccess === "Superadmin"
                    ? "purple"
                    : userHasOTPrivilege
                      ? "teal"
                      : normalizedUserAccess === "Teacher"
                        ? "green"
                        : "blue"
                }
                px={3}
                py={1}
                borderRadius="full"
                fontSize="sm"
              >
                {userHasOTPrivilege
                  ? "Observer (OT Privilege)"
                  : normalizedUserAccess === "Teacher"
                    ? "T (Teacher)"
                    : normalizedUserAccess === "Observer"
                      ? "O (Observer)"
                      : normalizedUserAccess}
              </Badge>
            </HStack>
          </Flex>

          <Divider mb={8} />

          <Descriptions
            bordered
            column={{ xxl: 2, xl: 2, lg: 2, md: 1, sm: 1, xs: 1 }}
            labelStyle={{
              fontWeight: 600,
              backgroundColor: "#fbfcfe",
              color: "#4a5568",
              width: "30%",
            }}
            contentStyle={{ backgroundColor: "#fff", color: "#2d3748" }}
          >
            <Descriptions.Item label="Employee ID">
              {renderEditableField(
                "Employee ID",
                userData.employeeId,
                "employeeId",
                {},
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Full Name">
              {renderEditableField("Full Name", userData.name, "name", {
                minLength: 3,
                message: "Name must be at least 3 characters long.",
              })}
              {errors.name && (
                <span
                  style={{ color: "red", display: "block", marginTop: "4px" }}
                >
                  {errors.name}
                </span>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Email">
              {renderEditableField("Email", userData.email, "email", {
                pattern: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
                message: "Please enter a valid email address.",
              })}
              {errors.email && (
                <span
                  style={{ color: "red", display: "block", marginTop: "4px" }}
                >
                  {errors.email}
                </span>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Mobile">
              {renderEditableField("Mobile", userData.mobile, "mobile", {
                pattern: /^[0-9]{10}$/,
                message: "Mobile number must be 10 digits.",
              })}
              {errors.mobile && (
                <span
                  style={{ color: "red", display: "block", marginTop: "4px" }}
                >
                  {errors.mobile}
                </span>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Access Level">
              {editStatus ? (
                <AntdSelect
                  value={currentEditAccess}
                  onChange={(val) => handleFieldChange("access", val, {})}
                  style={{ width: "100%" }}
                  options={[
                    { value: "Observer", label: "Observer" },
                    { value: "Teacher", label: "Teacher" },
                    { value: "Superadmin", label: "Superadmin" },
                  ]}
                />
              ) : (
                normalizedUserAccess || "N/A"
              )}
            </Descriptions.Item>
            {currentEditAccess === "Observer" && (
              <>
                <Descriptions.Item label="OT Privilege (Dual Role)">
                  {editStatus ? (
                    <AntdSelect
                      value={currentEditIsDualRole}
                      onChange={(val) => handleFieldChange("isDualRole", val, {})}
                      style={{ width: "100%" }}
                      options={[
                        { value: true, label: "Enabled (Observer with Teacher Privilege)" },
                        { value: false, label: "Disabled (Observer Only)" },
                      ]}
                    />
                  ) : (
                    <Tag
                      colorScheme={userHasOTPrivilege ? "teal" : "gray"}
                      variant={userHasOTPrivilege ? "solid" : "subtle"}
                    >
                      {userHasOTPrivilege ? "OT Privilege Enabled" : "Disabled"}
                    </Tag>
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="Overview Comment Access">
                  {editStatus ? (
                    <AntdSelect
                      value={
                        modifiedData.canAddNotebookComment !== undefined
                          ? modifiedData.canAddNotebookComment
                          : Boolean(userData.canAddNotebookComment)
                      }
                      onChange={(val) => handleFieldChange("canAddNotebookComment", val, {})}
                      style={{ width: "100%" }}
                      options={[
                        { value: true, label: "Enabled (Can add overview comments in Notebook Checking)" },
                        { value: false, label: "Disabled" },
                      ]}
                    />
                  ) : (
                    <Tag
                      colorScheme={userData.canAddNotebookComment ? "purple" : "gray"}
                      variant={userData.canAddNotebookComment ? "solid" : "subtle"}
                    >
                      {userData.canAddNotebookComment ? "Allowed" : "Not Allowed"}
                    </Tag>
                  )}
                </Descriptions.Item>
              </>
            )}
            <Descriptions.Item label="Account Status">
              {editStatus ? (
                <AntdSelect
                  value={
                    modifiedData.isActive !== undefined
                      ? modifiedData.isActive
                      : userData.isActive !== false
                  }
                  onChange={(val) => handleFieldChange("isActive", val, {})}
                  style={{ width: "100%" }}
                  options={[
                    { value: true, label: "Active (Allowed to login & appear in system)" },
                    { value: false, label: "Inactive (Blocked from login & hidden from tables)" },
                  ]}
                />
              ) : (
                <Tag
                  colorScheme={userData.isActive !== false ? "green" : "red"}
                  variant={userData.isActive !== false ? "subtle" : "solid"}
                >
                  {userData.isActive !== false ? "Active" : "Inactive"}
                </Tag>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Designation">
              {renderEditableField(
                "Designation",
                userData.designation,
                "designation",
                {},
              )}
            </Descriptions.Item>
            {renderRoleSpecificFields(normalizedUserAccess)}
            <Descriptions.Item label="Class">
              {renderEditableField("Class", userData.sclass, "sclass", {})}
            </Descriptions.Item>
            <Descriptions.Item label="Section">
              {renderEditableField("Section", userData.section, "section", {})}
            </Descriptions.Item>
          </Descriptions>
        </Box>
      </Box>
    </Box>
  );
};

export default UserDetails;

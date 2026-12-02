import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Input,
  message,
  Modal,
  Upload,
  Spin,
  Table,
} from "../../Components/UI";
import {
  UploadOutlined,
  PlusCircleOutlined,
  SearchOutlined,
  CloudFilled,
  DownloadOutlined,
  DeleteFilled,
  FilterOutlined,
} from "../../Components/UI/Icons";
import { Box, Flex, Heading, Text, HStack, Stack, Tag } from "@chakra-ui/react";
import * as XLSX from "xlsx";
import { Download, UserPlus } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import { BulkUserCreate, DeleteUser, GetUserList } from "../../redux/userSlice";
import { getAllTimes, isDualRoleUser, normalizeUserAccess, sanitizeEmail } from "../../Utils/auth";
import CreateUserForm from "../../Components/CreateUserForm";
import { recordFileDownloadAudit } from "../../Utils/auditLogger";
import EditUserModal from "../../Components/EditUserModal";
import AdminPinModal from "../../Components/AdminPinModal";
import { isAdminFeaturesUnlocked } from "../../Utils/adminUnlock";
import { Link } from "react-router-dom";
import { columnsCreate } from "../../Components/Data";
import SmartTable from "../../Components/SmartTable";
import { getUserColumns } from "../../Components/SmartTable/tableColumns";
import { usePermissions } from "../../context/PermissionsContext";

function Users() {
  const [open, setOpen] = useState(false);
  const [open2, setOpen2] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [excelData, setExcelData] = useState([]);
  const [loadingAction, setLoadingAction] = useState(false);
  const [allUsers, setAllUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(() => isAdminFeaturesUnlocked());
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const dispatch = useDispatch();

  useEffect(() => {
    const handleAdminUnlock = (e) => {
      setIsAdminUnlocked(Boolean(e.detail?.unlocked));
    };
    window.addEventListener("admin-features-unlock-changed", handleAdminUnlock);
    return () => {
      window.removeEventListener("admin-features-unlock-changed", handleAdminUnlock);
    };
  }, []);

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await dispatch(GetUserList({ page: 1, limit: 9999 }));
      if (res?.payload?.data) setAllUsers(res.payload.data);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleDownloadUsersVerified = async () => {
    setIsExporting(true);
    try {
      let usersList = allUsers;
      if (!usersList || usersList.length === 0) {
        const res = await dispatch(GetUserList({ page: 1, limit: 9999 }));
        if (res?.payload?.data) {
          usersList = res.payload.data;
          setAllUsers(usersList);
        }
      }

      if (!usersList || usersList.length === 0) {
        message.warning("No user records available to download.");
        return;
      }

      const formattedData = usersList.map((u, idx) => {
        const effectiveAccess = normalizeUserAccess(u.access);
        const isDual = isDualRoleUser(u);
        const created = u.createdAt
          ? getAllTimes(u.createdAt)?.formattedDate2 || String(u.createdAt)
          : "—";
        return {
          "S.No.": idx + 1,
          "Employee ID": u.employeeId || "—",
          "Custom ID": u.customId || "—",
          "Full Name": u.name || "—",
          "Email Address": u.email || "—",
          "Mobile Number": u.mobile || "—",
          "Access Role": effectiveAccess,
          "Special Privilege": isDual
            ? "OT (Observer + Teacher)"
            : u.canAddNotebookComment
            ? "Notebook Comments"
            : "None",
          "Account Status": u.isActive !== false ? "Active" : "Inactive",
          "Designation": u.designation || "—",
          "Coordinator": u.coordinator || "—",
          "HOD": u.hod || "—",
          "Mother Teacher": u.motherTeacher || "—",
          "Subject Teacher": u.subjectTeacher || "—",
          "Class": u.sclass || "—",
          "Section": u.section || "—",
          "Created Date": created,
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(formattedData);
      const colWidths = Object.keys(formattedData[0] || {}).map((key) => {
        const maxLen = Math.max(
          key.length,
          ...formattedData.map((row) => String(row[key] || "").length)
        );
        return { wch: Math.min(Math.max(maxLen + 2, 10), 40) };
      });
      if (worksheet) {
        worksheet["!cols"] = colWidths;
      }
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet || {}, "All Users");

      const dateStr = new Date().toISOString().split("T")[0];
      const fileName = `DLF_All_Users_${dateStr}.xlsx`;
      XLSX.writeFile(workbook, fileName);

      recordFileDownloadAudit({
        fileName,
        fileType: "Excel Spreadsheet (.xlsx)",
        module: "User Management (Full Users Export)",
      });

      message.success(`Successfully downloaded ${formattedData.length} user records.`);
    } catch (err) {
      console.error("Failed to export users:", err);
      message.error(err?.message || "Failed to download users.");
    } finally {
      setIsExporting(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [dispatch]);

  const DeleteUserRow = (userId) => {
    Modal.confirm({
      title: "Delete User?",
      content: "Are you sure you want to delete this user? This action cannot be undone.",
      okText: "Yes, Delete",
      okType: "danger",
      cancelText: "Cancel",
      onOk: async () => {
        setLoadingAction(true);
        try {
          await dispatch(DeleteUser(userId)).unwrap();
          message.success("User deleted successfully.");
          fetchUsers();
        } catch (err) {
          message.error(err?.message || "Failed to delete user.");
        } finally {
          setLoadingAction(false);
        }
      },
    });
  };

  const handleEditUser = (user) => {
    setEditingUser(user);
    setIsEditModalOpen(true);
  };

  const { canPerform } = usePermissions();
  const userCanEdit = canPerform("users", "canEdit");
  const userCanDelete = canPerform("users", "canDelete");

  const columns = useMemo(
    () =>
      getUserColumns({
        onEdit: handleEditUser,
        onDelete: DeleteUserRow,
        canEdit: userCanEdit,
        canDelete: userCanDelete,
      }),
    [userCanEdit, userCanDelete]
  );

  const generateRandomString = (length = 8) => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    return Array.from({ length }, () =>
      chars.charAt(Math.floor(Math.random() * chars.length))
    ).join("");
  };

  const handleExcelUpload = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target.result;
        const workbook = XLSX.read(data, { type: "binary" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(sheet);
        const isValid = jsonData.every((row) => {
          if (!row.customId) row.customId = generateRandomString();
          if (typeof row.email === "string") {
            row.email = sanitizeEmail(row.email);
          }
          return ["employeeId", "customId", "name", "email", "mobile", "access", "designation", "password"].every(
            (key) => key in row && row[key] !== null && row[key] !== ""
          );
        });
        if (!isValid) {
          message.error("Invalid file structure. Please check the template.");
          return;
        }
        const invalidRoleRow = jsonData.find(
          (row) => !["Superadmin", "Observer", "Teacher"].includes(String(row.access).trim())
        );
        if (invalidRoleRow) {
          const badRole = String(invalidRoleRow.access).trim();
          message.error(
            badRole === "OT"
              ? "OT is not a role. Set 'access' to Observer (and optional isDualRole = true for OT privilege)."
              : `Invalid role '${badRole}' in file. Allowed roles: Observer, Teacher, Superadmin.`
          );
          return;
        }
        setExcelData(jsonData);
        message.success("File processed successfully.");
      } catch {
        message.error("Error processing file.");
      }
    };
    reader.readAsBinaryString(file);
    return false;
  };

  const uploadToAPI = async () => {
    if (excelData.length === 0) {
      message.warning("No data to upload. Please upload a valid file.");
      return;
    }
    setLoadingAction(true);
    try {
      await dispatch(BulkUserCreate(excelData)).unwrap();
      message.success("Data uploaded successfully.");
      fetchUsers();
    } catch (err) {
      message.error(err?.message || "Failed to upload data.");
    } finally {
      setLoadingAction(false);
      setOpen2(false);
    }
  };

  return (
    <Box p={{ base: 4, md: 8 }} minH="calc(100vh - 72px)">
      <Flex justify="space-between" align="center" mb={6} flexWrap="wrap" gap={4}>
        <Box>
          <Heading size="lg" color="gray.800" mb={1}>User Management</Heading>
          <Text color="gray.500">Manage all users, view details, and perform bulk uploads.</Text>
        </Box>

        <HStack spacing={3} wrap="wrap">
          {isAdminUnlocked && (
            <Button
              leftIcon={<Download className="w-4 h-4" />}
              variant="outline"
              borderColor="brand.primary"
              color="brand.primary"
              _hover={{ bg: "brand.background", transform: "translateY(-1px)" }}
              _active={{ transform: "scale(0.98)" }}
              isLoading={isExporting}
              loadingText="Exporting..."
              disabled={loadingUsers || isExporting}
              onClick={handleDownloadUsersVerified}
              title="Download all users to Excel"
            >
              Download Users
            </Button>
          )}
          <Button
            leftIcon={<PlusCircleOutlined />}
            bg="brand.primary"
            color="white"
            _hover={{ bg: "brand.text", transform: "translateY(-2px)" }}
            onClick={() => setOpen(true)}
            px={6}
          >
            Create New User
          </Button>
          <Button
            leftIcon={<CloudFilled />}
            variant="outline"
            borderColor="brand.primary"
            color="brand.primary"
            _hover={{ bg: "brand.background" }}
            onClick={() => setOpen2(true)}
          >
            Bulk Upload
          </Button>
        </HStack>
      </Flex>

      <SmartTable
        title="All Users"
        columns={columns}
        data={allUsers}
        loading={loadingUsers || loadingAction}
        rowKey="employeeId"
        pageSize={10}
      />

      {/* Create User Modal */}
      <Modal
        footer={null}
        width={680}
        destroyOnClose
        title={
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e] flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <div className="text-base font-bold text-[#2D2A26] leading-tight">
                Create New User
              </div>
              <p className="text-xs text-[#5C5852] mt-0.5 mb-0 leading-none">
                Set up credentials, role assignment, and portal privileges
              </p>
            </div>
          </div>
        }
        open={open}
        confirmLoading={loadingAction}
        onCancel={() => setOpen(false)}
      >
        <CreateUserForm
          onOk={() => {
            setOpen(false);
            fetchUsers();
          }}
          onCancel={() => setOpen(false)}
        />
      </Modal>

      {/* Edit User Modal */}
      <EditUserModal
        open={isEditModalOpen}
        user={editingUser}
        onCancel={() => {
          setIsEditModalOpen(false);
          setEditingUser(null);
        }}
        onSuccess={() => {
          setIsEditModalOpen(false);
          setEditingUser(null);
          fetchUsers();
        }}
      />

      {/* Bulk Upload Modal */}
      <Modal
        footer={null}
        title={<Text fontSize="xl" fontWeight="bold" mb={4}>Bulk Upload Users</Text>}
        open={open2}
        onCancel={() => setOpen2(false)}
        width={800}
        centered
      >
        <Stack direction={{ base: "column", sm: "row" }} spacing={4} mb={6}>
          <Upload accept=".xlsx, .xls" beforeUpload={handleExcelUpload} showUploadList={false}>
            <Button icon={<UploadOutlined />} style={{ borderRadius: "8px", width: "100%" }}>
              Select Excel File
            </Button>
          </Upload>
          <Button type="primary" onClick={uploadToAPI} style={{ borderRadius: "8px" }}>
            OneClick Upload
          </Button>
        </Stack>
        <Box border="1px solid" borderColor="gray.200" borderRadius="lg" overflow="hidden" mb={4}>
          <Table
            dataSource={excelData}
            columns={columnsCreate}
            rowKey="employeeId"
            pagination={{ pageSize: 5 }}
            size="small"
          />
        </Box>
        <Link
          to="/assets/Template.xlsx"
          target="_blank"
          download
          onClick={() => {
            recordFileDownloadAudit({
              fileName: "Template.xlsx",
              fileType: "Excel Template (.xlsx)",
              module: "User Management (Bulk Import Template)",
            });
          }}
        >
          <Button type="link" icon={<DownloadOutlined />}>Download Excel Template</Button>
        </Link>
      </Modal>

      {/* PIN Verification Modal for Downloading Users */}
      <AdminPinModal
        isOpen={isPinModalOpen}
        onClose={() => setIsPinModalOpen(false)}
        onSuccess={handleDownloadUsersVerified}
        title="Admin PIN Required to Export Users"
        subtitle="Sensitive Employee Data Export"
        description="Please enter your 4-digit administrative PIN to authorize downloading all user accounts and contact information."
        submitText="Verify & Download"
      />
    </Box>
  );
}

export default Users;

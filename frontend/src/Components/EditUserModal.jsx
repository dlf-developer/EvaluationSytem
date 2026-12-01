import React, { useEffect, useState } from "react";
import { Modal, Form, Input, Select, Button, message } from "./UI";
import { Pencil, Save } from "lucide-react";
import { useDispatch } from "react-redux";
import { UpdateUser } from "../redux/userSlice";
import { buildUserRolePayload, isDualRoleUser, normalizeUserAccess } from "../Utils/auth";
import UserPrivilegesSection from "./UserPrivilegesSection";

const { Option } = Select;

function EditUserModal({ open, user, onCancel, onSuccess }) {
  const [form] = Form.useForm();
  const [isLoading, setIsLoading] = useState(false);
  const dispatch = useDispatch();

  const selectedAccess = Form.useWatch("access", form);

  useEffect(() => {
    if (user && open) {
      const normalizedAccess = normalizeUserAccess(user?.access) || "Observer";
      const isObserver = normalizedAccess === "Observer";
      form.setFieldsValue({
        employeeId: user?.employeeId || "",
        name: user?.name || "",
        email: user?.email || "",
        mobile: user?.mobile || "",
        access: normalizedAccess,
        isDualRole: isObserver && isDualRoleUser(user),
        canAddNotebookComment:
          isObserver &&
          Boolean(
            user?.canAddNotebookComment === true ||
              user?.canAddNotebookComment === "true"
          ),
        isActive: user?.isActive !== false,
        designation: user?.designation || "",
        sclass: user?.sclass || "",
        section: user?.section || "",
        coordinator: user?.coordinator || "",
        hod: user?.hod || "",
        motherTeacher: user?.motherTeacher || "",
        subjectTeacher: user?.subjectTeacher || "",
      });
    } else {
      form.resetFields();
    }
  }, [user, open, form]);

  useEffect(() => {
    if (open && selectedAccess && selectedAccess !== "Observer") {
      form.setFieldsValue({
        isDualRole: false,
        canAddNotebookComment: false,
      });
    }
  }, [open, selectedAccess, form]);

  const currentRole = selectedAccess || normalizeUserAccess(user?.access);
  const isObserverRole = currentRole === "Observer";
  const headerRoleLabel = user
    ? isDualRoleUser(user)
      ? "Observer · OT Privilege"
      : `${normalizeUserAccess(user?.access) || "User"} Account`
    : "";

  const handleSubmit = async () => {
    if (isLoading) return;
    try {
      const values = await form.validateFields();
      setIsLoading(true);
      const rolePayload = buildUserRolePayload(values);
      await dispatch(
        UpdateUser({
          id: user?._id,
          ...values,
          ...rolePayload,
          isActive: Boolean(values.isActive),
        })
      ).unwrap();

      message.success(`User "${values.name}" updated successfully.`);
      if (onSuccess) onSuccess();
    } catch (error) {
      if (error?.message) {
        message.error(error.message);
      } else if (typeof error === "string") {
        message.error(error);
      } else {
        message.error("Failed to update user. Please verify all fields.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      width={680}
      destroyOnClose
      title={
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e] flex items-center justify-center shrink-0">
            <Pencil className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-bold text-[#2D2A26] leading-tight">
                Edit User
              </span>
              {headerRoleLabel && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#4A6741]/10 text-[#1a4d2e] border border-[#4A6741]/20">
                  {headerRoleLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-[#5C5852] mt-0.5 mb-0 leading-none">
              {user?.name} · ID: {user?.employeeId || "—"}
            </p>
          </div>
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-2.5 w-full">
          <Button onClick={onCancel} disabled={isLoading} size="middle">
            Cancel
          </Button>
          <Button
            type="primary"
            icon={<Save className="w-4 h-4" />}
            onClick={handleSubmit}
            loading={isLoading}
            disabled={isLoading}
            size="middle"
          >
            {isLoading ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      }
    >
      <Form form={form} layout="vertical" onFinish={handleSubmit} className="pt-1">
        <div className="mb-3">
          <h4 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider mb-3">
            Personal Information
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
            <Form.Item
              name="employeeId"
              label="Employee ID"
              rules={[{ required: true, message: "Employee ID is required" }]}
            >
              <Input placeholder="e.g. EMP001" autoCorrect="off" autoCapitalize="none" />
            </Form.Item>

            <Form.Item
              name="name"
              label="Full Name"
              rules={[
                { required: true, message: "Full Name is required" },
                { min: 3, message: "Full Name must be at least 3 characters" },
              ]}
            >
              <Input placeholder="Enter full name" />
            </Form.Item>

            <Form.Item
              name="email"
              label="Email Address"
              rules={[
                { required: true, message: "Email is required" },
                { type: "email", message: "Enter a valid email" },
              ]}
            >
              <Input
                type="email"
                placeholder="user@dlps.co.in"
                autoCorrect="off"
                autoCapitalize="none"
              />
            </Form.Item>

            <Form.Item
              name="mobile"
              label="Mobile Number"
              rules={[
                { required: true, message: "Mobile Number is required" },
                {
                  pattern: /^[0-9]{10}$/,
                  message: "Enter a valid 10-digit mobile number",
                },
              ]}
            >
              <Input inputMode="numeric" placeholder="10-digit mobile number" />
            </Form.Item>
          </div>
        </div>

        <div className="mb-3 pt-3 border-t border-stone-200/80">
          <h4 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider mb-3">
            Role & Assignment
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
            <Form.Item
              name="designation"
              label="Designation"
              rules={[{ required: true, message: "Designation is required" }]}
            >
              <Input placeholder="e.g. Senior PGT Mathematics" />
            </Form.Item>

            <Form.Item
              name="access"
              label="Primary Access Level"
              rules={[{ required: true, message: "Please select an access level" }]}
            >
              <Select>
                <Option value="Teacher">Teacher</Option>
                <Option value="Observer">Observer</Option>
                <Option value="Superadmin">Superadmin</Option>
              </Select>
            </Form.Item>

            <Form.Item name="sclass" label="Class">
              <Input placeholder="e.g. 10th" />
            </Form.Item>

            <Form.Item name="section" label="Section">
              <Input placeholder="e.g. A" />
            </Form.Item>

            {currentRole === "Observer" && (
              <>
                <Form.Item name="coordinator" label="Coordinator Detail">
                  <Input placeholder="e.g. Middle Wing" />
                </Form.Item>
                <Form.Item name="hod" label="Head of Department (HOD)">
                  <Input placeholder="e.g. Science" />
                </Form.Item>
              </>
            )}

            {currentRole === "Teacher" && (
              <>
                <Form.Item name="motherTeacher" label="Mother Teacher">
                  <Input placeholder="Mother teacher info" />
                </Form.Item>
                <Form.Item name="subjectTeacher" label="Subject Teacher">
                  <Input placeholder="e.g. Mathematics" />
                </Form.Item>
              </>
            )}
          </div>
        </div>

        <UserPrivilegesSection
          isObserverRole={isObserverRole}
          sectionTitle="Account Status & Privileges"
        />
      </Form>
    </Modal>
  );
}

export default EditUserModal;

import React, { useEffect, useState } from "react";
import { Form, Input, Password, Select, Button, message } from "./UI";
import { UserPlus } from "lucide-react";
import { useDispatch } from "react-redux";
import { CreateUserList, GetUserList } from "../redux/userSlice";
import { buildUserRolePayload } from "../Utils/auth";
import UserPrivilegesSection from "./UserPrivilegesSection";

const { Option } = Select;

function CreateUserForm({ onOk, onCancel }) {
  const [isLoading, setIsLoading] = useState(false);
  const [form] = Form.useForm();
  const dispatch = useDispatch();

  const selectedAccess = Form.useWatch("access", form);
  const isObserverRole = selectedAccess === "Observer";

  useEffect(() => {
    if (selectedAccess && selectedAccess !== "Observer") {
      form.setFieldsValue({
        isDualRole: false,
        canAddNotebookComment: false,
      });
    }
  }, [selectedAccess, form]);

  const handleFinish = async (values) => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      const rolePayload = buildUserRolePayload(values);
      const payload = {
        ...values,
        ...rolePayload,
      };
      await dispatch(CreateUserList(payload)).unwrap();
      dispatch(GetUserList());
      message.success("User created successfully");
      form.resetFields();
      onOk();
    } catch (error) {
      message.error(error?.message || "Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (isLoading) return;
    try {
      await form.validateFields();
      form.submit();
    } catch {
      message.warning("Please fill all required fields correctly.");
    }
  };

  return (
    <Form
      form={form}
      layout="vertical"
      onFinish={handleFinish}
      initialValues={{
        access: "Observer",
        isDualRole: false,
        canAddNotebookComment: false,
        isActive: true,
      }}
      className="pt-1"
    >
      <div className="mb-3">
        <h4 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider mb-3">
          Account Information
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
              autoComplete="email"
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

          <div className="sm:col-span-2">
            <Form.Item
              name="password"
              label="Account Password"
              rules={[{ required: true, message: "Password is required" }]}
            >
              <Password
                placeholder="Create secure password"
                autoComplete="new-password"
              />
            </Form.Item>
          </div>
        </div>
      </div>

      <div className="mb-3 pt-3 border-t border-stone-200/80">
        <h4 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider mb-3">
          Role & Designation
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
          <Form.Item
            name="access"
            label="Primary Access Level"
            rules={[{ required: true, message: "Please select an access level" }]}
          >
            <Select>
              <Option value="Observer">Observer</Option>
              <Option value="Teacher">Teacher</Option>
              <Option value="Superadmin">Superadmin</Option>
            </Select>
          </Form.Item>

          <Form.Item
            name="designation"
            label="Designation"
            rules={[{ required: true, message: "Designation is required" }]}
          >
            <Input placeholder="e.g. Senior PGT Mathematics" />
          </Form.Item>
        </div>
      </div>

      <UserPrivilegesSection isObserverRole={isObserverRole} className="mb-4" />

      <div className="flex items-center justify-end gap-2.5 pt-3.5 border-t border-stone-200/80">
        <Button onClick={onCancel} disabled={isLoading} size="middle">
          Cancel
        </Button>
        <Button
          type="primary"
          icon={<UserPlus className="w-4 h-4" />}
          onClick={handleSubmit}
          loading={isLoading}
          disabled={isLoading}
          size="middle"
        >
          {isLoading ? "Creating..." : "Create User"}
        </Button>
      </div>
    </Form>
  );
}

export default CreateUserForm;

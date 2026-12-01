import React from "react";
import { Form, Switch } from "./UI";

/**
 * Clean symmetric Privileges & Account Status toggles shared by CreateUserForm & EditUserModal.
 * Uses CSS Grid so cards always match height and preserve DOM switch order.
 */
function UserPrivilegesSection({
  isObserverRole,
  sectionTitle = "Status & Privileges",
  className = "",
}) {
  return (
    <div className={`pt-3 border-t border-stone-200/80 ${className}`}>
      <h4 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider mb-3">
        {sectionTitle}
      </h4>

      {isObserverRole && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div className="px-4 py-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#2D2A26]">
              OT Privilege (Observer + Teacher)
            </span>
            <Form.Item name="isDualRole" valuePropName="checked" className="mb-0 shrink-0">
              <Switch />
            </Form.Item>
          </div>

          <div className="px-4 py-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#2D2A26]">
              Overview Comment Access
            </span>
            <Form.Item name="canAddNotebookComment" valuePropName="checked" className="mb-0 shrink-0">
              <Switch />
            </Form.Item>
          </div>
        </div>
      )}

      <div className="px-4 py-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-[#2D2A26]">
          Account Status
        </span>
        <Form.Item name="isActive" valuePropName="checked" className="mb-0 shrink-0">
          <Switch />
        </Form.Item>
      </div>
    </div>
  );
}

export default UserPrivilegesSection;

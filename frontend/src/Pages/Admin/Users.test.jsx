import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// Mock axios for Jest CJS environment
jest.mock("axios", () => {
  const mockAxios = {
    create: jest.fn(() => mockAxios),
    interceptors: {
      request: { use: jest.fn(), eject: jest.fn() },
      response: { use: jest.fn(), eject: jest.fn() },
    },
    get: jest.fn().mockResolvedValue({ data: {} }),
    post: jest.fn().mockResolvedValue({ data: {} }),
    put: jest.fn().mockResolvedValue({ data: {} }),
    delete: jest.fn().mockResolvedValue({ data: {} }),
  };
  return mockAxios;
});

// Mock @chakra-ui/react to bypass Jest ESM CJS resolution
jest.mock("@chakra-ui/react", () => {
  const React = require("react");
  const passthrough =
    (DefaultTag = "div") =>
    ({ children, as, ...props }) => {
      const Tag = typeof as === "string" ? as : DefaultTag;
      const safe = {};
      Object.keys(props).forEach((k) => {
        if (k === "onClick" || k === "className" || k === "style" || k === "id") {
          safe[k] = props[k];
        }
      });
      return React.createElement(Tag, safe, children);
    };

  return {
    Box: passthrough("div"),
    Flex: passthrough("div"),
    Heading: passthrough("h2"),
    Text: passthrough("p"),
    Button: ({ children, onClick, isLoading, loadingText, leftIcon, ...props }) =>
      React.createElement(
        "button",
        { onClick, type: "button", disabled: isLoading, ...props },
        leftIcon,
        isLoading ? loadingText : children
      ),
    HStack: passthrough("div"),
    Stack: passthrough("div"),
    Tag: passthrough("span"),
  };
});

jest.mock("../../Components/SmartTable", () => {
  const React = require("react");
  return function DummySmartTable({ title, data }) {
    return React.createElement(
      "div",
      { "data-testid": "smart-table" },
      `${title}: ${data?.length || 0} users`
    );
  };
});

import Users from "./Users";
import * as XLSX from "xlsx";
import { recordFileDownloadAudit } from "../../Utils/auditLogger";
import { GetUserList } from "../../redux/userSlice";
import { isAdminFeaturesUnlocked } from "../../Utils/adminUnlock";

jest.mock("../../Utils/adminUnlock", () => ({
  isAdminFeaturesUnlocked: jest.fn(() => false),
  setAdminFeaturesUnlocked: jest.fn(),
}));

const mockUsersData = [
  {
    _id: "u1",
    employeeId: "EMP001",
    customId: "CUST001",
    name: "Aman Sharma",
    email: "aman@dlps.co.in",
    mobile: "9876543210",
    access: "Teacher",
    isActive: true,
    designation: "TGT Mathematics",
    coordinator: "Wing Head 1",
    hod: "Math HOD",
    sclass: "IX",
    section: "A",
    createdAt: "2026-01-10T08:30:00.000Z",
  },
  {
    _id: "u2",
    employeeId: "EMP002",
    customId: "CUST002",
    name: "Pooja Verma",
    email: "pooja@dlps.co.in",
    mobile: "9876543211",
    access: "Observer",
    isDualRole: true,
    isActive: true,
    designation: "Academic Coordinator",
    createdAt: "2026-01-12T09:00:00.000Z",
  },
];

const mockDispatch = jest.fn(() =>
  Promise.resolve({
    payload: { data: mockUsersData },
    unwrap: () => Promise.resolve(mockUsersData),
  })
);

jest.mock("react-redux", () => ({
  useDispatch: () => mockDispatch,
  useSelector: jest.fn(() => mockUsersData),
}));

jest.mock("xlsx", () => ({
  utils: {
    json_to_sheet: jest.fn(() => ({})),
    book_new: jest.fn(() => ({})),
    book_append_sheet: jest.fn(),
  },
  writeFile: jest.fn(),
}));

jest.mock("../../Utils/auditLogger", () => ({
  recordFileDownloadAudit: jest.fn(),
}));

jest.mock("../../redux/userSlice", () => ({
  GetUserList: jest.fn(() => ({
    type: "user/GetUserList",
    payload: { data: mockUsersData },
  })),
  DeleteUser: jest.fn(),
  BulkUserCreate: jest.fn(),
}));

jest.mock("../../context/PermissionsContext", () => ({
  usePermissions: () => ({
    canPerform: () => true,
    refreshPermissions: jest.fn(),
  }),
}));

// Mock lucide-react icons for Jest
jest.mock("lucide-react", () => {
  const React = require("react");
  return new Proxy(
    {},
    {
      get: (_target, prop) => (props) =>
        React.createElement("span", { "data-icon": String(prop), ...props }),
    }
  );
});

describe("Users Component - PIN-Protected User Download (Profile Locked)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    isAdminFeaturesUnlocked.mockReturnValue(false);
    XLSX.utils.json_to_sheet.mockReturnValue({});
    XLSX.utils.book_new.mockReturnValue({});
    mockDispatch.mockImplementation(() =>
      Promise.resolve({
        payload: { data: mockUsersData },
        unwrap: () => Promise.resolve(mockUsersData),
      })
    );
  });

  const renderComponent = () =>
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

  test("does not show 'Download Users' button when locked (no PIN put in profile)", async () => {
    isAdminFeaturesUnlocked.mockReturnValue(false);
    renderComponent();

    // Standard buttons are visible
    expect(await screen.findByRole("button", { name: /Create New User/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bulk Upload/i })).toBeInTheDocument();

    // Download Users button is strictly hidden
    expect(screen.queryByRole("button", { name: /Download Users/i })).not.toBeInTheDocument();
  });

  test("shows 'Download Users' button when admin features are unlocked in profile", async () => {
    isAdminFeaturesUnlocked.mockReturnValue(true);
    renderComponent();

    const downloadBtn = await screen.findByRole("button", { name: /Download Users/i });
    expect(downloadBtn).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create New User/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bulk Upload/i })).toBeInTheDocument();
  });

  test("clicking 'Download Users' when unlocked triggers XLSX export and audit logging", async () => {
    isAdminFeaturesUnlocked.mockReturnValue(true);
    renderComponent();

    const downloadBtn = await screen.findByRole("button", { name: /Download Users/i });
    await waitFor(() => expect(downloadBtn).not.toBeDisabled());
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(XLSX.utils.json_to_sheet).toHaveBeenCalled();
      expect(XLSX.writeFile).toHaveBeenCalled();
      expect(recordFileDownloadAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          fileName: expect.stringMatching(/DLF_All_Users_\d{4}-\d{2}-\d{2}\.xlsx/),
          fileType: "Excel Spreadsheet (.xlsx)",
          module: "User Management (Full Users Export)",
        })
      );
    });
  });

  test("dynamically reveals 'Download Users' button when unlock event is dispatched from profile", async () => {
    isAdminFeaturesUnlocked.mockReturnValue(false);
    renderComponent();

    // Initially locked and hidden
    expect(screen.queryByRole("button", { name: /Download Users/i })).not.toBeInTheDocument();

    // Admin enters PIN in profile, which fires the unlock event
    fireEvent(
      window,
      new CustomEvent("admin-features-unlock-changed", { detail: { unlocked: true } })
    );

    // Button now appears
    expect(await screen.findByRole("button", { name: /Download Users/i })).toBeInTheDocument();
  });
});

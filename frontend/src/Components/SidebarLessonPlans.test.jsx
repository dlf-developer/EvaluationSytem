import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import Sidebar from "./Sidebar";
import { getUserId } from "../Utils/auth";
import { isAdminFeaturesUnlocked } from "../Utils/adminUnlock";
import { usePermissions } from "../context/PermissionsContext";

jest.mock("axios", () => {
  const mockAxios = {
    create: jest.fn(() => mockAxios),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  };
  return mockAxios;
});

jest.mock("../Utils/auth", () => ({
  getUserId: jest.fn(),
  getAllTimes: () => ({ formattedDate2: "16/12/2026" }),
}));

jest.mock("../Utils/adminUnlock", () => ({
  isAdminFeaturesUnlocked: jest.fn(),
}));

jest.mock("../context/PermissionsContext", () => ({
  usePermissions: jest.fn(),
}));

jest.mock("../hooks/useSessionPicker", () => ({
  useSessionPicker: () => ({ session: "2026-27", changeSession: jest.fn(), loading: false }),
  SESSIONS: ["2026-27"],
}));

jest.mock("@chakra-ui/react", () => {
  const React = require("react");
  const passthrough =
    (DefaultTag = "div") =>
    ({ children, as, to, ...props }) => {
      if (to) {
        return React.createElement("a", { href: to }, children);
      }
      const Tag = typeof as === "string" ? as : DefaultTag;
      return React.createElement(Tag, { onClick: props.onClick }, children);
    };
  return {
    Box: passthrough("div"),
    VStack: passthrough("div"),
    Text: passthrough("span"),
    Flex: passthrough("div"),
    Icon: passthrough("span"),
    Button: passthrough("button"),
    Heading: passthrough("h2"),
    Divider: passthrough("hr"),
    Avatar: passthrough("span"),
    Select: ({ children }) => React.createElement("div", null, children),
    Spinner: passthrough("span"),
    Tooltip: ({ children }) => React.createElement(React.Fragment, null, children),
  };
});

jest.mock("lucide-react", () => {
  const React = require("react");
  return new Proxy(
    {},
    {
      get: (_t, p) => (props) =>
        React.createElement("span", { "data-icon": String(p), ...props }),
    }
  );
});

describe("Sidebar Lesson Plans sub-items by role", () => {
  beforeEach(() => {
    isAdminFeaturesUnlocked.mockReturnValue(false);
    usePermissions.mockReturnValue({
      hasTabAccess: () => true,
    });
  });

  test("Superadmin sees Lesson Plans sub-items live without PIN", () => {
    getUserId.mockReturnValue({ name: "Principal Admin", access: "Superadmin" });

    render(
      <MemoryRouter initialEntries={["/lesson-plans"]}>
        <Sidebar collapsed={false} onCloseDrawer={jest.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText("Lesson Plans")).toBeInTheDocument();
    expect(screen.getByText("Lesson Planner")).toBeInTheDocument();
    expect(screen.getByText("Approve & Reject")).toBeInTheDocument();
    expect(screen.getByText("Teacher Monitoring")).toBeInTheDocument();
  });

  test("Teacher sees only a single Lesson Plans link with no sub-items", () => {
    getUserId.mockReturnValue({ name: "Pooja Verma", access: "Teacher" });

    render(
      <MemoryRouter initialEntries={["/lesson-plans"]}>
        <Sidebar collapsed={false} onCloseDrawer={jest.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText("Lesson Plans")).toBeInTheDocument();
    expect(screen.queryByText("Lesson Planner")).not.toBeInTheDocument();
    expect(screen.queryByText("Approve & Reject")).not.toBeInTheDocument();
    expect(screen.queryByText("Teacher Monitoring")).not.toBeInTheDocument();
  });

  test("Observer sees only a single Lesson Plans link with no sub-items", () => {
    getUserId.mockReturnValue({ name: "Meenakshi Senior", access: "Observer", isDualRole: true });

    render(
      <MemoryRouter initialEntries={["/lesson-plans"]}>
        <Sidebar collapsed={false} onCloseDrawer={jest.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText("Lesson Plans")).toBeInTheDocument();
    expect(screen.queryByText("Lesson Planner")).not.toBeInTheDocument();
    expect(screen.queryByText("Approve & Reject")).not.toBeInTheDocument();
    expect(screen.queryByText("Teacher Monitoring")).not.toBeInTheDocument();
  });
});

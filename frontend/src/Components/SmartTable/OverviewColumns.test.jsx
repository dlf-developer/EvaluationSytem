import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import {
  getFortnightlyColumns,
  getClassroomColumns,
  getNotebookColumns,
  getWeeklyColumns,
  getReportForm1Columns,
  getReportForm2Columns,
  getReportForm3Columns,
  getReportForm4Columns,
  getCoScholasticColumns,
} from "./tableColumns";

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

jest.mock("@chakra-ui/react", () => {
  const React = require("react");
  const passthrough =
    (Tag = "div") =>
    ({ children, onClick, title, ...rest }) =>
      React.createElement(Tag, { onClick, title }, children);
  return {
    Box: passthrough("div"),
    Flex: passthrough("div"),
    Text: passthrough("span"),
    Badge: passthrough("span"),
    Tag: passthrough("span"),
    TagLabel: passthrough("span"),
    TagLeftIcon: passthrough("span"),
    Button: passthrough("button"),
    HStack: passthrough("div"),
    VStack: passthrough("div"),
    Icon: passthrough("span"),
    Tooltip: ({ children }) => React.createElement(React.Fragment, null, children),
  };
});

jest.mock("../UI/Icons", () => {
  const React = require("react");
  return new Proxy(
    {},
    {
      get: (_t, p) => (props) =>
        React.createElement("span", { "data-icon": String(p), title: props?.title }),
    }
  );
});

jest.mock("../Reminder", () => () => <button type="button">Reminder</button>);

const renderActionCell = (columns, record) => {
  const actionCol = columns.find((col) => col.key === "action");
  return render(<MemoryRouter>{actionCol.render(null, record)}</MemoryRouter>);
};

describe("Overview report table columns (viewOnly)", () => {
  const sampleRecord = {
    _id: "rec-1",
    isTeacherComplete: true,
    isObserverComplete: true,
    isReflation: false,
    isTeacherCompletes: false,
    isObserverCompleted: false,
    observerForm: { sectionName: "Notes" },
  };

  test("Report Forms 1-4 and Co-Scholastic render ONLY View Report when viewOnly is true", () => {
    const colBuilders = [
      getReportForm1Columns({
        currentUserRole: "Superadmin",
        onDelete: jest.fn(),
        viewOnly: true,
      }),
      getReportForm2Columns({
        currentUserRole: "Superadmin",
        onDelete: jest.fn(),
        viewOnly: true,
      }),
      getReportForm3Columns({
        currentUserRole: "Observer",
        onDelete: jest.fn(),
        onOverviewComment: jest.fn(),
        canAddOverviewComment: true,
        viewOnly: true,
      }),
      getReportForm4Columns({
        currentUserRole: "Observer",
        onDelete: jest.fn(),
        viewOnly: true,
      }),
      getCoScholasticColumns({
        currentUserRole: "Observer",
        onDelete: jest.fn(),
        viewOnly: true,
      }),
    ];

    colBuilders.forEach((cols) => {
      const { unmount } = renderActionCell(cols, sampleRecord);
      const buttons = screen.getAllByRole("button");
      expect(buttons).toHaveLength(1);
      expect(buttons[0]).toHaveTextContent("View Report");
      expect(screen.queryByText("Edit")).not.toBeInTheDocument();
      expect(screen.queryByText("Continue Form")).not.toBeInTheDocument();
      expect(screen.queryByText("Reflection")).not.toBeInTheDocument();
      expect(screen.queryByText("Overview Comment")).not.toBeInTheDocument();
      expect(screen.queryByText("Reminder")).not.toBeInTheDocument();
      expect(screen.queryByTitle("Delete")).not.toBeInTheDocument();
      unmount();
    });
  });

  test("Main Co-Scholastic table (viewOnly=false) preserves Edit, Continue Form, Reminder, and Delete", () => {
    const cols = getCoScholasticColumns({
      currentUserRole: "Observer",
      onDelete: jest.fn(),
      viewOnly: false,
    });
    renderActionCell(cols, sampleRecord);

    expect(screen.getByText("View Report")).toBeInTheDocument();
    expect(screen.getByText("Continue Form")).toBeInTheDocument();
    expect(screen.getByText("Edit")).toBeInTheDocument();
    expect(screen.getByTitle("Delete")).toBeInTheDocument();
  });

  test("Main form tables (Fortnightly, Walkthrough, Notebook, Weekly4, Co-Scholastic) show Delete next to View Report for Superadmin & Observer when permitted", () => {
    const completedRecord = {
      _id: "rec-done",
      isTeacherComplete: true,
      isCoordinatorComplete: true,
      isObserverInitiation: true,
      isObserverComplete: true,
      isReflation: true,
      isTeacherCompletes: true,
      isObserverCompleted: true,
      isCompleted: true,
    };

    const builders = [
      (role, onDelete, canDeleteRecord) =>
        getFortnightlyColumns({ currentUserRole: role, onDelete, canDeleteRecord }),
      (role, onDelete, canDeleteRecord) =>
        getClassroomColumns({ currentUserRole: role, onDelete, canDeleteRecord }),
      (role, onDelete, canDeleteRecord) =>
        getNotebookColumns({ currentUserRole: role, onDelete, canDeleteRecord }),
      (role, onDelete, canDeleteRecord) =>
        getWeeklyColumns({ currentUserRole: role, onDelete, canDeleteRecord }),
      (role, onDelete, canDeleteRecord) =>
        getCoScholasticColumns({ currentUserRole: role, onDelete, canDeleteRecord, viewOnly: false }),
    ];

    ["Superadmin", "Observer"].forEach((role) => {
      builders.forEach((buildCols) => {
        const onDelete = jest.fn();
        const { unmount } = renderActionCell(buildCols(role, onDelete), completedRecord);
        expect(screen.getByText("View Report")).toBeInTheDocument();
        expect(screen.getByTitle("Delete")).toBeInTheDocument();
        unmount();

        const denied = renderActionCell(buildCols(role, onDelete, () => false), completedRecord);
        expect(screen.getByText("View Report")).toBeInTheDocument();
        expect(screen.queryByTitle("Delete")).not.toBeInTheDocument();
        denied.unmount();
      });
    });
  });
});

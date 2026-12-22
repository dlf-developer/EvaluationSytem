import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPut = jest.fn();

jest.mock("axios", () => {
  const mockAxios = {
    create: jest.fn(() => mockAxios),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    put: (...args) => mockPut(...args),
    delete: jest.fn(),
  };
  return mockAxios;
});

jest.mock("lucide-react", () => {
  const React = require("react");
  return new Proxy(
    {},
    {
      get: (_target, prop) => () =>
        React.createElement("span", { "data-icon": String(prop) }),
    }
  );
});

jest.mock("@chakra-ui/react", () => {
  const React = require("react");
  const passthrough =
    (DefaultTag = "div") =>
    ({ children, as, leftIcon, onClick, isLoading, isDisabled, ...props }) => {
      const Tag = typeof as === "string" ? as : DefaultTag;
      const safe = {};
      if (onClick) safe.onClick = onClick;
      if (props.className) safe.className = props.className;
      if (props.title) safe.title = props.title;
      if (Tag === "button" && (isDisabled || isLoading)) {
        safe.disabled = true;
      }
      return React.createElement(Tag, safe, leftIcon, children);
    };
  return {
    Box: passthrough("div"),
    Flex: passthrough("div"),
    SimpleGrid: passthrough("div"),
    Heading: passthrough("h2"),
    Text: passthrough("p"),
    VStack: passthrough("div"),
    HStack: passthrough("div"),
    Stack: passthrough("div"),
    Badge: passthrough("span"),
    Tag: passthrough("span"),
    Avatar: passthrough("div"),
    Button: passthrough("button"),
  };
});

jest.mock("../../Components/Reminder", () => {
  const React = require("react");
  return ({ id }) =>
    React.createElement("span", { "data-testid": `reminder-${id}` }, "Send Reminder");
});

jest.mock("../../Utils/auth", () => ({
  getToken: jest.fn(() => "test-token"),
  getRefreshToken: jest.fn(() => null),
  setTokens: jest.fn(),
  clearTokens: jest.fn(),
  getActiveRole: jest.fn(() => "Observer"),
  getAllTimes: jest.fn(() => ({ formattedDate2: "04/12/2026" })),
  isDualRoleUser: jest.fn(() => false),
  normalizeUserAccess: jest.fn((a) => a),
  getUserId: jest.fn(() => ({ id: "obs_1", access: "Observer", name: "Akriti Sinha" })),
}));

import { getNotebookColumns, getClassroomColumns } from "../../Components/SmartTable/tableColumns";
import ObserverNotebook from "./FormInside/ObserverNotebook";
import noteBookReducer, { EditNoteBook } from "../../redux/Form/noteBookSlice";
import classroomWalkthroughReducer from "../../redux/Form/classroomWalkthroughSlice";

const makeStore = () =>
  configureStore({
    reducer: {
      notebook: noteBookReducer,
      walkThroughForm: classroomWalkthroughReducer,
    },
  });

describe("Notebook Checking Step 1 enforcement & Walkthrough Duplicate button", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("getNotebookColumns blocks Observer from Continue Form until Teacher completes Step 1", () => {
    const cols = getNotebookColumns({ currentUserRole: "Observer" });
    const actionCol = cols.find((c) => c.key === "action");

    const pendingStep1Record = {
      _id: "nb_pending",
      isTeacherComplete: false,
      isObserverComplete: false,
      isReflation: false,
    };

    const { rerender } = render(
      <MemoryRouter>{actionCol.render(null, pendingStep1Record)}</MemoryRouter>
    );
    expect(screen.queryByRole("button", { name: /Continue Form/i })).not.toBeInTheDocument();
    expect(screen.getByTestId("reminder-nb_pending")).toBeInTheDocument();

    const readyForStep2Record = {
      _id: "nb_ready",
      isTeacherComplete: true,
      isObserverComplete: false,
      isReflation: false,
    };

    rerender(<MemoryRouter>{actionCol.render(null, readyForStep2Record)}</MemoryRouter>);
    expect(screen.getByRole("button", { name: /Continue Form/i })).toBeInTheDocument();
  });

  test("ObserverNotebook blocks Step 2 evaluation when Teacher Step 1 is pending", async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        _id: "nb_1",
        isTeacherComplete: false,
        isObserverComplete: false,
        teacherID: { _id: "t_1", name: "Vasudha Gill" },
        grenralDetails: {
          className: "Class I",
          Section: "Lily",
          Subject: "English",
        },
      },
    });

    const store = makeStore();
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/notebook-checking-proforma/create/nb_1"]}>
          <Routes>
            <Route path="/notebook-checking-proforma/create/:id" element={<ObserverNotebook />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Waiting for Teacher Self-Evaluation \(Step 1\)/i)
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /Submit Completed Evaluation/i })
    ).not.toBeInTheDocument();
  });

  test("getClassroomColumns renders Duplicate button only for Observer and calls onDuplicate", () => {
    const onDuplicate = jest.fn();
    const record = {
      _id: "cw_1",
      isTeacherCompletes: false,
      isObserverCompleted: true,
    };

    const obsCols = getClassroomColumns({
      currentUserRole: "Observer",
      onDuplicate,
    });
    const obsAction = obsCols.find((c) => c.key === "action");

    const { rerender } = render(
      <MemoryRouter>{obsAction.render(null, record)}</MemoryRouter>
    );
    const dupBtn = screen.getByRole("button", { name: /Duplicate/i });
    expect(dupBtn).toBeInTheDocument();
    fireEvent.click(dupBtn);
    expect(onDuplicate).toHaveBeenCalledWith("cw_1");

    const teacherCols = getClassroomColumns({
      currentUserRole: "Teacher",
      onDuplicate,
    });
    const teacherAction = teacherCols.find((c) => c.key === "action");
    rerender(<MemoryRouter>{teacherAction.render(null, record)}</MemoryRouter>);
    expect(screen.queryByRole("button", { name: /Duplicate/i })).not.toBeInTheDocument();
  });

  test("EditNoteBook thunk surfaces backend 400 message via rejectWithValue", async () => {
    mockPut.mockRejectedValueOnce({
      message: "Request failed with status code 400",
      response: {
        status: 400,
        data: {
          success: false,
          message: "Teacher must complete Step 1 before the Observer can submit Step 2.",
        },
      },
    });

    const store = makeStore();
    const action = await store.dispatch(
      EditNoteBook({ id: "nb_1", data: { isTeacherComplete: true } })
    );

    expect(action.meta.requestStatus).toBe("rejected");
    expect(action.payload?.message).toBe(
      "Teacher must complete Step 1 before the Observer can submit Step 2."
    );
  });
});

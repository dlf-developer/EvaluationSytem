import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = jest.fn();
const mockDispatch = jest.fn();

jest.mock("react-router-dom", () => {
  const actual = jest.requireActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => ({ id: "form123" }),
  };
});

jest.mock("react-redux", () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) =>
    selector({
      user: { GetObserverLists: [], Notification: [{ _id: "n1", title: "Test Notif", route: "fortnightly-monitor/create/form123", status: "unSeen" }] },
      Forms: {
        loading: false,
        GetSingleForms: {
          _id: "form123",
          createdAt: "2026-11-20T00:00:00.000Z",
          teacherForm: null,
          observerForm: undefined,
        },
      },
    }),
}));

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
    SimpleGrid: passthrough("div"),
    Heading: passthrough("h2"),
    Text: passthrough("span"),
    Badge: passthrough("span"),
    Image: ({ alt }) => React.createElement("img", { alt }),
    Tag: passthrough("span"),
  };
});

jest.mock("@react-pdf/renderer", () => {
  const React = require("react");
  return {
    __esModule: true,
    default: { pdf: jest.fn(() => ({ toBlob: jest.fn().mockResolvedValue(new Blob()) })) },
    PDFViewer: ({ children }) => React.createElement("div", { "data-testid": "pdf-viewer" }, children),
  };
});

jest.mock("../../Pages/Reports/Documents/MyDocument", () => {
  const React = require("react");
  return function MockDoc() {
    return React.createElement("div", null, "MockPDF");
  };
});

jest.mock("../../Utils/auth", () => ({
  getToken: () => "fake-token",
  getRefreshToken: () => "fake-refresh",
  setTokens: jest.fn(),
  clearTokens: jest.fn(),
  getActiveRole: () => "Observer",
  switchActiveRole: jest.fn(),
  getUserId: () => ({ id: "obs1", name: "Archana", access: "Observer" }),
}));

jest.mock("../../Utils/auditLogger", () => ({
  recordFileDownloadAudit: jest.fn(),
  recordRoleSwitchAudit: jest.fn(),
}));

import OB_FortnightlyMonitorEdit from "../Observer/OB_FortnightlyMonitorEdit";
import FortnightlyMonitorEdit from "../Teachers/FortnightlyMonitorEdit";
import Reader from "../Reports/Reader";
import Navbar from "../../Components/Navbar";

describe("Fortnightly Monitor fixes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("OB_FortnightlyMonitorEdit submits via EditUpdate without selfEvaluationScore and navigates to report", async () => {
    mockDispatch.mockImplementation((action) => {
      if (typeof action === "function" || action?.type) {
        return Promise.resolve({
          payload: {
            _id: "form123",
            createdAt: "2026-11-20T00:00:00.000Z",
            teacherForm: { classCleanliness: "Yes" },
            observerForm: { classCleanliness: "Yes" },
            isTeacherComplete: true,
            isCoordinatorComplete: false,
            success: true,
            message: "Form updated successfully!",
          },
        });
      }
      return Promise.resolve({ payload: { success: true } });
    });

    render(<OB_FortnightlyMonitorEdit />);

    const submitBtn = await screen.findByRole("button", { name: /Submit Evaluation/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/fortnightly-monitor/report/form123");
    });
    expect(mockNavigate).not.toHaveBeenCalledWith("/fortnightly-monitor");
  });

  test("OB_FortnightlyMonitorEdit re-enables button if EditUpdate fails", async () => {
    let callCount = 0;
    mockDispatch.mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) {
        return Promise.resolve({
          payload: {
            _id: "form123",
            createdAt: "2026-11-20T00:00:00.000Z",
            teacherForm: { classCleanliness: "Yes" },
            observerForm: { classCleanliness: "Yes" },
          },
        });
      }
      return Promise.resolve({
        payload: undefined,
        error: { message: "Server failure" },
      });
    });

    render(<OB_FortnightlyMonitorEdit />);

    const submitBtn = await screen.findByRole("button", { name: /Submit Evaluation/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitBtn).not.toBeDisabled();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test("OB_FortnightlyMonitorEdit renders safely when isTeacherComplete is true but teacherForm is null", async () => {
    mockDispatch.mockImplementation(() =>
      Promise.resolve({
        payload: {
          _id: "form123",
          createdAt: "2026-11-20T00:00:00.000Z",
          teacherForm: null,
          observerForm: { classCleanliness: "Yes" },
          isTeacherComplete: true,
          isCoordinatorComplete: false,
        },
      })
    );

    render(<OB_FortnightlyMonitorEdit />);
    expect(await screen.findByText(/Fortnightly Monitor Evaluation/i)).toBeInTheDocument();
  });

  test("FortnightlyMonitorEdit navigates to report on successful submit", async () => {
    mockDispatch.mockImplementation(() =>
      Promise.resolve({
        payload: {
          _id: "form123",
          createdAt: "2026-11-20T00:00:00.000Z",
          teacherForm: { classCleanliness: "Yes" },
          success: true,
          message: "Form updated successfully!",
        },
      })
    );

    render(<FortnightlyMonitorEdit />);

    const submitBtn = await screen.findByRole("button", { name: /Update Evaluation/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/fortnightly-monitor/report/form123");
    });
  });

  test("Reader renders safely when teacherForm is null and observerForm is undefined", () => {
    render(<Reader />);
    expect(screen.getByText(/Fortnightly Monitor Report/i)).toBeInTheDocument();
  });

  test("Navbar normalizes notification routes without leading slash before navigating", async () => {
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    );
    const bellBtn = screen.getByRole("button", { name: /Notifications/i });
    fireEvent.click(bellBtn);

    const notifEl = await screen.findByText("Test Notif");
    fireEvent.click(notifEl);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/fortnightly-monitor/create/form123");
    });
  });
});

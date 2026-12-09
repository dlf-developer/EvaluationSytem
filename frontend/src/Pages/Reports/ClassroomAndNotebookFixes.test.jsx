import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import NotebookPDF from "./NotebookPDF";
import ClassroomWalkthroughReader from "./ClassroomWalkthroughReader";
import CoScholasticReport from "./CoScholasticReport";
import WalkthroughDoc from "./Documents/WalkthroughDoc";
import CoScholasticDoc from "./Documents/CoScholasticDoc";
import SchoolFormHeader from "../../Components/Forms/SchoolFormHeader";
import { resolvePdfSchoolHeader } from "./Documents/pdfHeaderHelper";
import {
  normalizeNotebookSectionRows,
  enrichNotebookPayloadWithQuestions,
} from "../Forms/FormInside/notebookQuestions";
import {
  BANNER_BASE64,
  DLWS_BANNER_BASE64,
  LOGO_BASE64,
} from "./logoAssets";
import ReactPDF from "@react-pdf/renderer";
import { GetNoteBookForm } from "../../redux/Form/noteBookSlice";
import { GetWalkThroughForm } from "../../redux/Form/classroomWalkthroughSlice";
import { GetCoScholasticForm } from "../../redux/Form/coScholasticSlice";

jest.mock("@chakra-ui/react", () => {
  const React = require("react");
  const passthrough =
    (DefaultTag = "div") =>
    ({ children, as, ...props }) => {
      const Tag = typeof as === "string" ? as : DefaultTag;
      const safe = {};
      Object.keys(props).forEach((k) => {
        if (
          k === "onClick" ||
          k === "className" ||
          k === "style" ||
          k === "id" ||
          k === "disabled" ||
          k === "src" ||
          k === "alt"
        ) {
          safe[k] = props[k];
        }
      });
      return React.createElement(Tag, safe, children);
    };

  return {
    Box: passthrough("div"),
    Flex: passthrough("div"),
    SimpleGrid: passthrough("div"),
    Grid: passthrough("div"),
    Heading: passthrough("h2"),
    Text: passthrough("p"),
    Image: passthrough("img"),
    VStack: passthrough("div"),
    HStack: passthrough("div"),
    Badge: passthrough("span"),
    Button: ({ children, onClick, isLoading, isDisabled, loadingText, leftIcon, ...props }) =>
      React.createElement(
        "button",
        {
          onClick,
          type: "button",
          disabled: Boolean(isLoading || isDisabled),
        },
        leftIcon,
        isLoading && loadingText ? loadingText : children
      ),
  };
});

jest.mock("@react-pdf/renderer", () => {
  const React = require("react");
  const comp = (tag) => ({ children }) => React.createElement(tag, null, children);
  return {
    __esModule: true,
    default: {
      pdf: jest.fn(() => ({
        toBlob: jest.fn().mockResolvedValue(new Blob(["%PDF"], { type: "application/pdf" })),
      })),
    },
    PDFViewer: comp("div"),
    Document: comp("div"),
    Page: comp("div"),
    View: comp("div"),
    Text: comp("span"),
    Image: comp("img"),
    StyleSheet: { create: (s) => s },
    Font: { register: jest.fn() },
  };
});

jest.mock("../../redux/Form/noteBookSlice", () => ({
  GetNoteBookForm: jest.fn(() => ({ type: "NOOP" })),
  EditNoteBook: jest.fn(),
}));

jest.mock("../../redux/Form/classroomWalkthroughSlice", () => ({
  GetWalkThroughForm: jest.fn(() => ({ type: "NOOP" })),
}));

jest.mock("../../redux/Form/coScholasticSlice", () => ({
  GetCoScholasticForm: jest.fn(() => ({ type: "NOOP" })),
}));

jest.mock("../../Utils/auditLogger", () => ({
  recordFileDownloadAudit: jest.fn(),
}));

jest.mock("../../Utils/auth", () => ({
  getAllTimes: () => ({ formattedDate2: "09/12/2026" }),
  getUserId: () => ({ id: "admin-1", name: "Principal", access: "Superadmin" }),
}));

jest.mock("lucide-react", () => {
  const React = require("react");
  return new Proxy(
    {},
    {
      get: (_t, p) => (props) => React.createElement("span", { "data-icon": String(p), ...props }),
    }
  );
});

describe("Notebook Questions, DLWS Form Head, and Classroom Observation PDF Downloads", () => {
  const originalSchool = process.env.REACT_APP_SCHOOL;

  beforeEach(() => {
    jest.clearAllMocks();
    GetNoteBookForm.mockReturnValue({ type: "NOOP" });
    GetWalkThroughForm.mockReturnValue({ type: "NOOP", payload: {} });
    GetCoScholasticForm.mockReturnValue({ type: "NOOP" });
    ReactPDF.pdf.mockImplementation(() => ({
      toBlob: jest.fn().mockResolvedValue(new Blob(["%PDF"], { type: "application/pdf" })),
    }));
    global.URL.createObjectURL = jest.fn(() => "blob:mock-pdf");
    global.URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    if (originalSchool === undefined) {
      delete process.env.REACT_APP_SCHOOL;
    } else {
      process.env.REACT_APP_SCHOOL = originalSchool;
    }
  });

  test("NotebookPDF restores Observer Response questions even when DB entries omit .question", () => {
    const store = configureStore({
      reducer: {
        notebook: () => ({
          isLoading: false,
          formDataList: {
            _id: "nb-1",
            grenralDetails: {
              NameofObserver: { name: "Ms. Archana Singh" },
              className: "Class V",
              Section: "Rose",
              Subject: "Science",
              DateOfObservation: "2026-12-08",
            },
            teacherID: { name: "Ms. Sharmishtha" },
            NotebooksTeacher: { Absentees: 0, ClassStrength: 2, Defaulters: 0, NotebooksSubmitted: 4 },
            NotebooksObserver: { Absentees: 0, ClassStrength: 2, Defaulters: 0, NotebooksSubmitted: 4 },
            TeacherForm: {
              maintenanceOfNotebooks: [
                {
                  question: "I have checked that NBs are in a good physical condition.",
                  answer: "3",
                  remark: "",
                },
                {
                  question: "I have checked that the work presentation is neat.",
                  answer: "3",
                  remark: "",
                },
              ],
            },
            ObserverForm: {
              maintenanceOfNotebooks: [
                { answer: "2", remark: "" },
                { answer: "2", remark: "" },
              ],
            },
          },
        }),
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/notebook-checking-proforma/report/nb-1"]}>
          <Routes>
            <Route path="/notebook-checking-proforma/report/:id" element={<NotebookPDF />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    // Both Teacher Response AND Observer Response render the two questions
    expect(
      screen.getAllByText("I have checked that NBs are in a good physical condition.")
    ).toHaveLength(2);
    expect(
      screen.getAllByText("I have checked that the work presentation is neat.")
    ).toHaveLength(2);
  });

  test("normalizeNotebookSectionRows and enrichNotebookPayloadWithQuestions fill missing questions", () => {
    const normalized = normalizeNotebookSectionRows("qualityOfLearner", [{ answer: "2" }]);
    expect(normalized[0].question).toBe("I have checked / addressed the common misconceptions");

    const enriched = enrichNotebookPayloadWithQuestions({
      maintenanceOfNotebooks: [{ answer: "3" }],
    });
    expect(enriched.maintenanceOfNotebooks[0].question).toBe(
      "I have checked that NBs are in a good physical condition."
    );
  });

  test("SchoolFormHeader and PDF header show Darbari Lal Foundation World School banner alone in DLWS mode", () => {
    process.env.REACT_APP_SCHOOL = "DLWS";
    const { rerender } = render(<SchoolFormHeader />);
    const dlwsImg = screen.getByAltText("Darbari Lal Foundation World School");
    expect(dlwsImg).toHaveAttribute("src", DLWS_BANNER_BASE64);
    expect(resolvePdfSchoolHeader()).toMatchObject({
      isDlws: true,
      showCrest: false,
      logoSrc: null,
      bannerSrc: DLWS_BANNER_BASE64,
    });

    process.env.REACT_APP_SCHOOL = "DLPS";
    rerender(<SchoolFormHeader />);
    const dlpsImgs = screen.getAllByAltText("DLF Public School");
    expect(dlpsImgs).toHaveLength(2);
    expect(dlpsImgs[0]).toHaveAttribute("src", LOGO_BASE64);
    expect(dlpsImgs[1]).toHaveAttribute("src", BANNER_BASE64);
  });

  test("WalkthroughDoc & CoScholasticDoc render cleanly with partial/object metadata and download succeeds", async () => {
    const sampleWalkthrough = {
      _id: "wt-1",
      createdBy: { name: "Ms. Observer" },
      grenralDetails: {
        NameoftheVisitingTeacher: { name: "Mr. Teacher" },
        className: { className: "Class VIII" },
        Section: "A",
        Subject: "Mathematics",
      },
      essentialAggrements: [{ answer: "4" }],
      planingAndPreparation: [{ answer: "3" }],
      classRoomEnvironment: [{ answer: "4" }],
      instruction: [{ answer: "4" }],
      ObserverFeedback: [{ answer: "Clear explanation" }],
      TeacherFeedback: [],
    };

    const sampleCoScholastic = {
      _id: "cs-1",
      createdBy: { name: "Ms. Observer" },
      grenralDetails: {
        NameoftheVisitingTeacher: { name: "Ms. Art Teacher" },
        className: "Class VI",
        Section: "Lily",
        Subject: "Music",
        Topic: "Classical Ragas",
      },
      classroomManagement: [{ question: "Routine", answer: "4" }],
      isTeacherCompletes: false,
      totalScores: 32,
      scoreOutof: 40,
      percentageScore: 80,
      Grade: "A",
    };

    expect(() => render(<WalkthroughDoc data={sampleWalkthrough} />)).not.toThrow();
    expect(() => render(<CoScholasticDoc data={sampleCoScholastic} />)).not.toThrow();

    const store = configureStore({
      reducer: {
        walkThroughForm: () => ({ loading: false, formDataList: sampleWalkthrough }),
        coScholastic: () => ({ isLoading: false, formDataList: sampleCoScholastic }),
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/classroom-walkthrough/report/wt-1"]}>
          <Routes>
            <Route
              path="/classroom-walkthrough/report/:id"
              element={<ClassroomWalkthroughReader />}
            />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    const wtBtn = screen.getByRole("button", { name: /Download PDF/i });
    fireEvent.click(wtBtn);
    await waitFor(() => {
      expect(ReactPDF.pdf).toHaveBeenCalled();
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/co-scholastic/report/cs-1"]}>
          <Routes>
            <Route path="/co-scholastic/report/:id" element={<CoScholasticReport />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
    const csButtons = screen.getAllByRole("button", { name: /Download PDF/i });
    fireEvent.click(csButtons[csButtons.length - 1]);
    await waitFor(() => {
      expect(ReactPDF.pdf).toHaveBeenCalledTimes(2);
    });
  });
});

import React from "react";
import { render, screen } from "@testing-library/react";
import { normalizeFeedbackEntries } from "../../Utils/feedbackHelpers";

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
      get: (target, prop) => {
        if (prop === "__esModule") return true;
        return React.forwardRef((props, ref) =>
          React.createElement("span", {
            ...props,
            ref,
            "data-icon": prop,
          }),
        );
      },
    },
  );
});

jest.mock("./fontAssets", () => ({
  NOTO_REGULAR_BASE64: "data:font/ttf;base64,",
  NOTO_BOLD_BASE64: "data:font/ttf;base64,",
}));

jest.mock("./logoAssets", () => ({
  LOGO_BASE64: "data:image/png;base64,",
  BANNER_BASE64: "data:image/png;base64,",
}));

jest.mock("@react-pdf/renderer", () => {
  const React = require("react");
  const passthrough =
    (tag = "div") =>
    ({ children, ...props }) =>
      React.createElement(
        tag,
        { "data-pdf": tag },
        children,
      );
  return {
    __esModule: true,
    default: { pdf: jest.fn() },
    PDFViewer: passthrough("div"),
    Document: passthrough("div"),
    Page: passthrough("section"),
    View: passthrough("div"),
    Text: passthrough("span"),
    Image: passthrough("img"),
    StyleSheet: { create: (styles) => styles },
    Font: { register: jest.fn() },
  };
});

jest.mock("@chakra-ui/react", () => {
  const React = require("react");
  const passthrough =
    (DefaultTag = "div") =>
    ({ children, as, ...props }) => {
      const Tag = typeof as === "string" ? as : DefaultTag;
      const safe = {};
      if (props.id) safe.id = props.id;
      if (props.className) safe.className = props.className;
      return React.createElement(Tag, safe, children);
    };
  return {
    Box: passthrough("div"),
    Flex: passthrough("div"),
    Heading: passthrough("h2"),
    Text: passthrough("p"),
    Image: passthrough("img"),
    VStack: passthrough("div"),
    HStack: passthrough("div"),
    Badge: passthrough("span"),
    Divider: passthrough("hr"),
    SimpleGrid: passthrough("div"),
    Button: passthrough("button"),
    Tabs: passthrough("div"),
    TabList: passthrough("div"),
    Tab: passthrough("button"),
    TabPanels: passthrough("div"),
    TabPanel: passthrough("div"),
    Stat: passthrough("div"),
    StatLabel: passthrough("span"),
    StatNumber: passthrough("span"),
  };
});

import { Form1Card, Form5Card, getAllAttachments } from "./WingCoordinatorReport";
import { getForm1Score } from "../../Utils/calculateScore";
import WingCoordinatorDoc from "./Documents/WingCoordinatorDoc";

describe("Co-Scholastic (form5) feedback visibility in Monthly Report", () => {
  test("normalizeFeedbackEntries handles arrays, objects, plain strings, and blank items", () => {
    expect(
      normalizeFeedbackEntries([
        {
          question: "What went well?",
          answer: "Strong student engagement.",
        },
        { question: "Empty", answer: "   " },
      ]),
    ).toEqual([
      {
        question: "What went well?",
        answer: "Strong student engagement.",
      },
    ]);

    expect(
      normalizeFeedbackEntries({
        0: {
          question: "Prompt 1",
          answer: "Clear reflection.",
        },
        1: {
          title: "Prompt 2",
          comment: "More practice planned.",
        },
      }),
    ).toEqual([
      { question: "Prompt 1", answer: "Clear reflection." },
      {
        question: "Prompt 2",
        answer: "More practice planned.",
      },
    ]);

    expect(
      normalizeFeedbackEntries("Single string remark"),
    ).toEqual([
      { question: "", answer: "Single string remark" },
    ]);

    expect(normalizeFeedbackEntries(null)).toEqual([]);
  });

  test("Form5Card renders both ObserverFeedback and TeacherFeedback comments", () => {
    const coScholasticItem = {
      _id: "cosch-1",
      grenralDetails: {
        NameoftheVisitingTeacher: {
          name: "Ms. Vasudha Gill",
        },
        className: "Class V",
        Section: "A",
        Subject: "Music",
        DateOfObservation: "2026-12-01T00:00:00.000Z",
      },
      createdBy: { name: "Ms. Akriti Sinha" },
      percentageScore: "88",
      ObserverFeedback: [
        {
          question: "What went well?",
          answer: "Warm classroom rapport and pacing.",
        },
        {
          question: "Areas that need work",
          answer: "Include quieter students early.",
        },
      ],
      TeacherFeedback: [
        {
          question:
            "1. What is working well for you as an educator?",
          answer:
            "Group rhythm activities kept learners focused.",
        },
        {
          question:
            "2. What are your key takeaways from the feedback shared?",
          answer:
            "Will rotate turn-taking explicitly next week.",
        },
      ],
    };

    render(<Form5Card item={coScholasticItem} index={0} />);

    expect(
      screen.getByText(
        "Warm classroom rapport and pacing.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Include quieter students early."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Group rhythm activities kept learners focused.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Will rotate turn-taking explicitly next week.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Obs:")).toHaveLength(2);
    expect(screen.getAllByText("Teacher:")).toHaveLength(2);
  });

  test("WingCoordinatorDoc renders Co-Scholastic Observer Feedback and Teacher Feedback in PDF", () => {
    const reportData = {
      range: ["2026-11-01", "2026-11-30"],
      className: ["Class V"],
      userId: { name: "Wing Coordinator" },
      form5: [
        {
          _id: "cosch-pdf-1",
          grenralDetails: {
            NameoftheVisitingTeacher: {
              name: "Ms. Teacher",
            },
            className: "Class V",
            Section: "Lily",
            Subject: "Dance",
            DateOfObservation: "2026-11-20T00:00:00.000Z",
          },
          createdBy: { name: "Ms. Observer" },
          percentageScore: "92",
          ObserverFeedback: [
            {
              question: "What went well?",
              answer: "Creative choreography integration.",
            },
          ],
          TeacherFeedback: [
            {
              question: "Key Takeaways",
              answer: "Will reinforce warm-up timing.",
            },
          ],
        },
      ],
    };

    render(<WingCoordinatorDoc data={reportData} />);

    expect(
      screen.getByText(
        "Co-Scholastic Classroom Observation",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Observer Feedback"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Creative choreography integration.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Teacher Feedback"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Will reinforce warm-up timing."),
    ).toBeInTheDocument();
  });
});

describe("Fortnightly Monitor (form1) OutOf calculation in Monthly Report", () => {
  test("getForm1Score uses DB OutOf/totalScore when saved and excludes N/A items", () => {
    // 1. Both DB OutOf & answers present (with N/A items excluded)
    expect(
      getForm1Score({
        q1: "Yes",
        q2: "Sometimes",
        q3: "No",
        q4: "N/A",
        q5: "N/A",
        totalScore: 1.5,
        OutOf: 3,
      }),
    ).toEqual({ score: 1.5, total: 3 });

    // 2. Fallback when DB OutOf is missing / 0 -> excludes N/A
    expect(
      getForm1Score({
        q1: "Yes",
        q2: "Yes",
        q3: "N/A",
        q4: "N/A",
        q5: "Sometimes",
      }),
    ).toEqual({ score: 2.5, total: 3 });

    // 3. Summary-only DB snapshot (OutOf/totalScore without raw keys)
    expect(
      getForm1Score({
        totalScore: 28,
        OutOf: 31,
      }),
    ).toEqual({ score: 28, total: 31 });
  });

  test("Form1Card and WingCoordinatorDoc render reduced OutOf score when N/A is selected", () => {
    const form1Item = {
      _id: "f1-na-1",
      teacherID: { name: "Ms. Sharmishtha Sen" },
      userId: { name: "Ms. Archana Singh" },
      className: "Class I",
      section: "Rose",
      date: "2026-10-07T00:00:00.000Z",
      teacherForm: {
        q1: "Yes",
        q2: "Yes",
        q3: "N/A",
        q4: "N/A",
        totalScore: 2,
        OutOf: 2,
      },
      observerForm: {
        q1: "Yes",
        q2: "Sometimes",
        q3: "No",
        q4: "N/A",
        totalScore: 1.5,
        OutOf: 3,
      },
    };

    const { unmount } = render(<Form1Card item={form1Item} index={0} />);
    expect(screen.getByText("2/2")).toBeInTheDocument();
    expect(screen.getByText("1.5/3")).toBeInTheDocument();
    unmount();

    render(
      <WingCoordinatorDoc
        data={{
          range: ["2026-10-01", "2026-10-31"],
          className: ["Class I"],
          userId: { name: "Ms. Archana Singh" },
          form1: [form1Item],
        }}
      />,
    );
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByText("1.5 / 3")).toBeInTheDocument();
  });

  test("getAllAttachments extracts uploaded files from monthlyReport array and object maps", () => {
    const files = getAllAttachments({
      monthlyReport: [
        {
          question: "Monthly Annexure",
          files: [
            { name: "timetable.pdf", type: "application/pdf", url: "data:application/pdf;base64,JVBERi0=" },
            null,
          ],
        },
        {
          question: "Subject Tracker",
          files: {
            0: { name: "tracker.pdf", type: "application/pdf", url: "data:application/pdf;base64,JVBERi0=" },
          },
        },
      ],
    });

    expect(files).toHaveLength(2);
    expect(files.map((f) => f.name)).toEqual(["timetable.pdf", "tracker.pdf"]);

    const legacyFiles = getAllAttachments({
      report: [
        {
          files: [{ name: "legacy.pdf", type: "application/pdf", url: "data:application/pdf;base64,JVBERi0=" }],
        },
      ],
    });
    expect(legacyFiles).toHaveLength(1);
    expect(legacyFiles[0].name).toBe("legacy.pdf");
  });
});

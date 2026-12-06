import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import ExecutiveAnalytics from "./ExecutiveAnalytics";
import { axiosInstanceToken } from "../../redux/instence";
import { isAdminFeaturesUnlocked } from "../../Utils/adminUnlock";

jest.mock("@chakra-ui/react", () => {
  const React = require("react");
  const passthrough =
    (DefaultTag = "div") =>
    ({ children, as, ...props }) => {
      const Tag = typeof as === "string" ? as : DefaultTag;
      const safe = {};
      Object.keys(props).forEach((k) => {
        if (k === "onClick" || k === "className" || k === "style" || k === "id" || k === "disabled") {
          safe[k] = props[k];
        }
      });
      return React.createElement(Tag, safe, children);
    };

  return {
    Box: passthrough("div"),
    SimpleGrid: passthrough("div"),
    Flex: passthrough("div"),
    Heading: passthrough("h2"),
    Text: passthrough("p"),
    Badge: passthrough("span"),
    Progress: passthrough("div"),
    Divider: passthrough("hr"),
    Tag: passthrough("span"),
    HStack: passthrough("div"),
  };
});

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

jest.mock("../../redux/instence", () => ({
  axiosInstanceToken: {
    get: jest.fn(),
  },
}));

jest.mock("../../Utils/adminUnlock", () => ({
  isAdminFeaturesUnlocked: jest.fn(),
  setAdminFeaturesUnlocked: jest.fn(),
  verifyAndUnlockAdminFeatures: jest.fn(),
}));

const MOCK_ANALYTICS_RESPONSE = {
  success: true,
  timeframe: "session",
  timeframeLabel: "Academic Session 2026-2027",
  totalEvaluations: 12,
  overallAverageScore: 86,
  totalTeachers: 24,
  totalObservers: 6,
  gradeDistribution: { "A+": 5, A: 4, B: 2, C: 1, D: 0 },
  domainPerformance: [
    { name: "Classroom Environment & Management", score: 88, benchmark: 80 },
  ],
  monthlyTrends: [
    { month: "Nov 26", evaluations: 5, lessonPlans: 8 },
    { month: "Dec 26", evaluations: 7, lessonPlans: 14 },
  ],
  recentHighlights: [
    {
      id: "ev-1",
      teacherName: "Ms. Sharmishtha Sen",
      observerName: "Ms. Archana Singh",
      subject: "English",
      formType: "Classroom Walkthrough",
      percentage: 91,
      grade: "A+",
      date: "2026-12-05T10:00:00.000Z",
    },
  ],
  lessonPlanAnalytics: {
    totalUploads: 22,
    uniqueUploaders: 11,
    totalPeriodsPlanned: 110,
    coveredClassesCount: 5,
    totalConfiguredClasses: 8,
    totalCurriculumSlots: 40,
    coveredCurriculumSlots: 22,
    curriculumCoverageRate: 55,
    latestWeekNumber: 50,
    latestWeekCoverageRate: 45,
    classCoverage: [
      {
        classId: "cls-7",
        className: "Class VII",
        sectionsCount: 2,
        subjectsCount: 4,
        totalSlots: 8,
        coveredSlots: 6,
        coveragePct: 75,
        uploadCount: 6,
      },
    ],
    subjectBreakdown: [{ subject: "Science", uploads: 7, periods: 35, uniqueTeachers: 3 }],
    stimuliBreakdown: [{ name: "Visual", count: 14 }],
    fileTypeBreakdown: [{ name: "PDF", count: 12 }, { name: "DOCX", count: 10 }],
    topUploaders: [
      {
        id: "t-1",
        name: "Pooja Verma",
        employeeId: "EMP101",
        uploadsCount: 5,
        periodsPlanned: 25,
      },
    ],
    recentUploads: [
      {
        id: "lp-1",
        className: "Class VII",
        sections: ["Lily", "Rose"],
        subject: "Science",
        weekNumber: 50,
        topic: "Light, shadows and reflections",
        uploadedBy: "Pooja Verma",
        createdAt: "2026-12-06T10:00:00.000Z",
      },
    ],
    auditSummary: {
      total: 18,
      creates: 10,
      updates: 2,
      views: 4,
      downloads: 2,
      deletes: 0,
    },
    recentAuditEvents: [
      {
        id: "aud-lp-1",
        action: "CREATE",
        module: "Lesson Plans",
        userName: "Pooja Verma",
        userRole: "Teacher",
        details: "Uploaded lesson plan for Class VII (Lily, Rose) - Science [Week 50]",
        ipAddress: "127.0.0.1",
        deviceType: "Desktop",
        createdAt: "2026-12-06T10:00:00.000Z",
      },
    ],
  },
  bestPracticesAnalytics: {
    inTimeframeCount: 3,
    repositoryTotal: 15,
    timeframeStats: {
      total: 3,
      uniqueContributors: 2,
      nepAlignedPractices: 3,
      gradeDistribution: [{ name: "Middle (VI-VIII)", count: 2 }],
      themeDistribution: [{ name: "Experiential Learning", count: 3 }],
      pedagogyBreakdown: [{ name: "Inquiry-Based Learning", count: 2 }],
      nepBreakdown: [{ name: "Critical Thinking", count: 3 }],
      topContributors: [{ name: "Meera Nair", count: 2, themesCount: 2, gradesCovered: "Middle (VI-VIII)" }],
      recentPractices: [
        {
          id: 101,
          title: "Hands-On Optics Lab",
          teacher: "Meera Nair",
          grade: ["Middle (VI-VIII)"],
          theme: ["Experiential Learning"],
          createdAt: "2026-12-06T08:00:00.000Z",
        },
      ],
    },
    repositoryStats: {
      total: 15,
      uniqueContributors: 9,
      nepAlignedPractices: 14,
      gradeDistribution: [],
      themeDistribution: [],
      pedagogyBreakdown: [],
      nepBreakdown: [],
      topContributors: [],
      recentPractices: [],
    },
    auditSummary: {
      total: 9,
      creates: 2,
      bulkCreates: 1,
      views: 4,
      downloads: 2,
      deletes: 0,
    },
    recentAuditEvents: [
      {
        id: "aud-bp-1",
        action: "VIEW",
        module: "Best Practices",
        userName: "Archana Singh",
        userRole: "Observer",
        details: 'Viewed best practice "Hands-On Optics Lab"',
        ipAddress: "127.0.0.1",
        deviceType: "Desktop",
        createdAt: "2026-12-06T11:00:00.000Z",
      },
    ],
  },
  monitoringSummary: {
    totalMonitoredEvents: 27,
    lessonPlansEvents: 18,
    bestPracticesEvents: 9,
    recentFeed: [
      {
        id: "aud-lp-1",
        action: "CREATE",
        module: "Lesson Plans",
        userName: "Pooja Verma",
        userRole: "Teacher",
        details: "Uploaded lesson plan for Class VII (Lily, Rose) - Science [Week 50]",
        ipAddress: "127.0.0.1",
        deviceType: "Desktop",
        createdAt: "2026-12-06T10:00:00.000Z",
      },
      {
        id: "aud-bp-1",
        action: "VIEW",
        module: "Best Practices",
        userName: "Archana Singh",
        userRole: "Observer",
        details: 'Viewed best practice "Hands-On Optics Lab"',
        ipAddress: "127.0.0.1",
        deviceType: "Desktop",
        createdAt: "2026-12-06T11:00:00.000Z",
      },
    ],
  },
};

const renderAnalytics = () =>
  render(
    <MemoryRouter>
      <ExecutiveAnalytics />
    </MemoryRouter>
  );

describe("ExecutiveAnalytics (Lesson Plans & Best Practices Analytics + Monitoring)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    isAdminFeaturesUnlocked.mockReturnValue(true);
    axiosInstanceToken.get.mockResolvedValue({ data: MOCK_ANALYTICS_RESPONSE });
  });

  test("renders All Overview with Lesson Plans, Best Practices, and Monitored Audit Stream", async () => {
    renderAnalytics();

    await waitFor(() => {
      expect(screen.getByText("Lesson Plan Uploads")).toBeInTheDocument();
      expect(screen.getByText("Best Practices Bank")).toBeInTheDocument();
      expect(screen.getByText("Monitored Audit Events")).toBeInTheDocument();
      expect(
        screen.getByText(/Live Monitoring: Lesson Plans & Best Practices Audit Stream/i)
      ).toBeInTheDocument();
      expect(screen.getByText(/55% curriculum coverage/i)).toBeInTheDocument();
    });
  });

  test("switches to Lesson Plans and Best Practices tabs showing detailed analytics and audit monitors", async () => {
    renderAnalytics();

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Lesson Plans/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /Lesson Plans/i }));
    await waitFor(() => {
      expect(screen.getByText(/Class-Wise Section & Subject Coverage/i)).toBeInTheDocument();
      expect(screen.getByText("Light, shadows and reflections")).toBeInTheDocument();
      expect(screen.getByText(/Lesson Plans Audit & File Access Monitor/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /Best Practices/i }));
    await waitFor(() => {
      expect(screen.getByText(/Pedagogy & NEP 2020 Alignment/i)).toBeInTheDocument();
      expect(screen.getByText("Hands-On Optics Lab")).toBeInTheDocument();
      expect(screen.getByText(/Best Practices Audit & Engagement Monitor/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /Evaluations/i }));
    await waitFor(() => {
      expect(screen.getByText(/Pedagogical Domain Mastery/i)).toBeInTheDocument();
      expect(screen.getByText("Ms. Sharmishtha Sen")).toBeInTheDocument();
    });
  });
});

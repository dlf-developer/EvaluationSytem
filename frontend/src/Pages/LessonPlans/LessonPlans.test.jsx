import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import LessonPlansPage from "./LessonPlansPage";
import LessonPlanPreviewDrawer from "./LessonPlanPreviewDrawer";
import { buildWeekDescriptor } from "./lessonPlanUtils";
import {
  fetchClassDetailsForLessonPlansApi,
  fetchLessonPlansApi,
  fetchLessonPlanFileBlobApi,
  fetchLessonPlanPreviewApi,
  fetchLessonPlanPreviewPdfBlobApi,
  deleteLessonPlanApi,
  fetchMyLessonPlanAssignmentsApi,
  requestLessonPlanAssignmentsApi,
  fetchAdminAssignmentQueueApi,
  modifyPendingAssignmentRequestApi,
  reviewLessonPlanAssignmentApi,
  updateTeacherAssignmentsByAdminApi,
  fetchLessonPlanMonitoringAnalyticsApi,
  previewComplianceWarningEmailApi,
  sendComplianceWarningEmailsApi,
  fetchLessonPlanCommentsApi,
  addLessonPlanCommentApi,
} from "../../redux/lessonPlansApi";
import { getUserId } from "../../Utils/auth";
import { usePermissions } from "../../context/PermissionsContext";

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
          React.createElement("span", { ...props, ref, "data-icon": prop })
        );
      },
    }
  );
});

jest.mock("docx-preview", () => ({
  renderAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock("../../redux/lessonPlansApi", () => ({
  fetchClassDetailsForLessonPlansApi: jest.fn(),
  fetchLessonPlansApi: jest.fn(),
  createLessonPlanApi: jest.fn(),
  updateLessonPlanApi: jest.fn(),
  deleteLessonPlanApi: jest.fn(),
  fetchLessonPlanFileBlobApi: jest.fn(),
  fetchLessonPlanPreviewApi: jest.fn(),
  fetchLessonPlanPreviewPdfBlobApi: jest.fn(),
  fetchMyLessonPlanAssignmentsApi: jest.fn(),
  requestLessonPlanAssignmentsApi: jest.fn(),
  fetchAdminAssignmentQueueApi: jest.fn(),
  modifyPendingAssignmentRequestApi: jest.fn(),
  reviewLessonPlanAssignmentApi: jest.fn(),
  updateTeacherAssignmentsByAdminApi: jest.fn(),
  fetchLessonPlanMonitoringAnalyticsApi: jest.fn(),
  previewComplianceWarningEmailApi: jest.fn(),
  sendComplianceWarningEmailsApi: jest.fn(),
  fetchLessonPlanCommentsApi: jest.fn(),
  addLessonPlanCommentApi: jest.fn(),
}));

jest.mock("../../Utils/auth", () => ({
  getUserId: jest.fn(),
}));

jest.mock("../../context/PermissionsContext", () => ({
  usePermissions: jest.fn(),
}));

const MOCK_CLASSES = [
  {
    _id: "cls-1",
    className: "Class I",
    sections: [{ name: "A" }],
    subjects: [{ name: "Art" }],
  },
  {
    _id: "cls-7",
    className: "Class VII",
    sections: [{ name: "Lily" }, { name: "Rose" }],
    subjects: [{ name: "Science" }, { name: "Mathematics" }],
  },
];

const CURRENT_WEEK = buildWeekDescriptor(new Date());

const MOCK_PLANS = [
  {
    _id: "lp-1",
    weekKey: CURRENT_WEEK.weekKey,
    weekNumber: CURRENT_WEEK.weekNumber,
    classId: "cls-7",
    className: "Class VII",
    sections: ["Lily"],
    subject: "Science",
    topic: "Light, shadows and reflections",
    periods: 5,
    stimuli: ["Visual", "Hands-on"],
    stimulusDetails: "Torch and mirror demo",
    file: {
      originalName: "Class VII Lily Science W50.docx",
      storedName: "lp_1.docx",
      fileType: "docx",
      size: 20480,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    },
    createdBy: { _id: "teacher-1", name: "Pooja Verma", access: "Teacher" },
    updatedAt: "2026-12-07T08:00:00.000Z",
  },
  {
    _id: "lp-2",
    weekKey: CURRENT_WEEK.weekKey,
    weekNumber: CURRENT_WEEK.weekNumber,
    classId: "cls-7",
    className: "Class VII",
    sections: ["Lily", "Rose"],
    subject: "Mathematics",
    topic: "Linear Equations",
    periods: 6,
    stimuli: ["Visual"],
    file: {
      originalName: "Class VII Math W50.pdf",
      storedName: "lp_2.pdf",
      fileType: "pdf",
      size: 102400,
      mimeType: "application/pdf",
    },
    createdBy: { _id: "teacher-2", name: "Rahul Bansal", access: "Teacher" },
    updatedAt: "2026-12-07T09:00:00.000Z",
  },
];

const DEFAULT_APPROVED_SLOTS = [
  { _id: "a1", classId: "cls-1", className: "Class I", section: "A", subject: "Art" },
  { _id: "a2", classId: "cls-7", className: "Class VII", section: "Lily", subject: "Science" },
  { _id: "a3", classId: "cls-7", className: "Class VII", section: "Rose", subject: "Science" },
  { _id: "a4", classId: "cls-7", className: "Class VII", section: "Lily", subject: "Mathematics" },
  { _id: "a5", classId: "cls-7", className: "Class VII", section: "Rose", subject: "Mathematics" },
];

const renderPage = (initialRoute = "/lesson-plans") =>
  render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <Routes>
        <Route path="/lesson-plans" element={<LessonPlansPage />} />
        <Route path="/lesson-plans/:view" element={<LessonPlansPage />} />
      </Routes>
    </MemoryRouter>
  );

describe("LessonPlansPage (Dynamic DB Matrix, Previews, and Permissions)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    fetchClassDetailsForLessonPlansApi.mockResolvedValue(MOCK_CLASSES);
    fetchLessonPlansApi.mockResolvedValue(MOCK_PLANS);
    fetchLessonPlanPreviewApi.mockResolvedValue({
      kind: "docx",
      sections: [{ type: "paragraph", text: "Warm-up activity with mirrors." }],
    });
    fetchLessonPlanPreviewPdfBlobApi.mockRejectedValue(new Error("LibreOffice unavailable locally"));
    require("docx-preview").renderAsync.mockResolvedValue(undefined);
    fetchLessonPlanFileBlobApi.mockResolvedValue(new Blob(["%PDF-1.4"], { type: "application/pdf" }));
    deleteLessonPlanApi.mockResolvedValue({ success: true });
    fetchMyLessonPlanAssignmentsApi.mockResolvedValue({
      success: true,
      approved: DEFAULT_APPROVED_SLOTS,
      pendingAdd: [],
      pendingRemove: [],
      denied: [],
      counts: { approved: 5, pendingAdd: 0, pendingRemove: 0, denied: 0 },
    });
    requestLessonPlanAssignmentsApi.mockResolvedValue({
      success: true,
      message: "Submitted request for Admin approval.",
    });
    fetchAdminAssignmentQueueApi.mockResolvedValue({
      success: true,
      pendingRequests: [],
      rawPendingCount: 0,
      teachers: [],
      classDetails: MOCK_CLASSES,
    });
    reviewLessonPlanAssignmentApi.mockResolvedValue({
      success: true,
      message: "Approved 2 pending request(s) cleanly.",
    });
    modifyPendingAssignmentRequestApi.mockResolvedValue({
      success: true,
      message: "Modified and approved combinations cleanly.",
    });
    updateTeacherAssignmentsByAdminApi.mockResolvedValue({
      success: true,
      message: "Updated assignments.",
    });
    fetchLessonPlanMonitoringAnalyticsApi.mockResolvedValue({
      threshold: 80,
      warningNotificationsEnabled: true,
      weeks: [{ weekKey: CURRENT_WEEK.weekKey, weekNumber: CURRENT_WEEK.weekNumber, label: CURRENT_WEEK.label, spanLabel: CURRENT_WEEK.spanLabel }],
      summary: {
        regularTeachers: 1,
        monitoredTeachers: 2,
        belowThresholdTeachers: 1,
        overallComplianceRate: 70,
        totalUploadedSlots: 7,
        totalExpectedSlots: 10,
        unassignedTeachers: 0,
        alertsSentCount: 0,
      },
      teachers: [],
    });
    previewComplianceWarningEmailApi.mockResolvedValue({
      subject: "Compliance Warning: Lesson Plan Upload Rate (60%) Below 80% Requirement",
      html: "<div>Official Weekly Compliance Warning (Below 80% Threshold)</div>",
    });
    sendComplianceWarningEmailsApi.mockResolvedValue({
      success: true,
      message: "Processed 1 teacher(s) below 80%; delivered 1 warning email(s).",
    });
    fetchLessonPlanCommentsApi.mockResolvedValue([]);
    addLessonPlanCommentApi.mockImplementation(async (id, text) => ({
      success: true,
      message: "Comment added to lesson plan timeline.",
      data: {
        comment: {
          _id: "c-new",
          text,
          authorName: "Pooja Verma",
          authorRole: "Teacher",
          createdAt: "2026-12-22T10:15:00.000Z",
        },
        comments: [
          {
            _id: "c-new",
            text,
            authorName: "Pooja Verma",
            authorRole: "Teacher",
            createdAt: "2026-12-22T10:15:00.000Z",
          },
        ],
      },
    }));
    global.URL.createObjectURL = jest.fn(() => "blob:mock-url");
    global.URL.revokeObjectURL = jest.fn();
  });

  test("renders dynamic classes/sections/subjects divided section-wise", async () => {
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: (_doc, action) => action !== "canDelete",
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.getByText("Class I")).toBeInTheDocument();
      expect(screen.getByText("Class I - A")).toBeInTheDocument();
      expect(screen.getByText("Art")).toBeInTheDocument();
      expect(screen.getByText("Light, shadows and reflections")).toBeInTheDocument();
      expect(screen.getAllByText("Linear Equations").length).toBe(2);
    });
    expect(screen.queryByText(/Not in class curriculum/i)).not.toBeInTheDocument();
  });

  test("always divides multi-section classes section-wise even when all sections share identical plans", async () => {
    fetchLessonPlansApi.mockResolvedValue([MOCK_PLANS[1]]);
    getUserId.mockReturnValue({ id: "teacher-2", name: "Rahul Bansal", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.getByText("Class I - A")).toBeInTheDocument();
      expect(screen.getAllByText("Linear Equations")).toHaveLength(2);
    });
    expect(screen.queryByText(/All sections \(/i)).not.toBeInTheDocument();
  });

  test("owner Teacher can edit own plan but NOT delete, and cannot edit another teacher's plan", async () => {
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: (_doc, action) => ["canView", "canCreate", "canEdit"].includes(action),
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Light, shadows and reflections")).toBeInTheDocument();
    });

    // Open own plan (.docx) -> opens visual docx-preview viewer; Edit visible, Delete NOT visible
    fireEvent.click(screen.getByText("Light, shadows and reflections"));
    await waitFor(() => {
      expect(require("docx-preview").renderAsync).toHaveBeenCalled();
    });
    expect(screen.getByRole("button", { name: /Edit/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Download/i }).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: /Close preview/i }));

    // Open another teacher's plan -> neither Edit nor Delete is shown
    fireEvent.click(screen.getAllByText("Linear Equations")[0]);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Download/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();
  });

  test("Superadmin sees both Edit and Delete actions on any teacher's posted plan", async () => {
    getUserId.mockReturnValue({ id: "admin-1", name: "Principal Admin", access: "Superadmin" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getAllByText("Linear Equations").length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText("Linear Equations")[0]);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Edit/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Delete/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Download/i })).toBeInTheDocument();
    });
  });

  test("hides Upload Lesson Plan tab and enforces revoked permissions from Admin Permissions tab", async () => {
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: (_doc, action) => action === "canView", // canCreate & canEdit revoked
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Light, shadows and reflections")).toBeInTheDocument();
    });
    expect(screen.queryByRole("tab", { name: /Upload Lesson Plan/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Light, shadows and reflections"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Download/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Edit/i })).not.toBeInTheDocument();
  });

  test("Upload tab renders dynamic DB class, subject, and custom section checkboxes", async () => {
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });

    renderPage("/lesson-plans/upload");

    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Upload Plan/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/Triggers \/ stimulus/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Stimulus details/i)).not.toBeInTheDocument();
  });

  test("filters overview section-wise via custom Section selector and resets cleanly", async () => {
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.getByText("Class I - A")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("All sections"));
    await waitFor(() => {
      expect(screen.getByText("Rose")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Rose"));

    await waitFor(() => {
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.queryByText("Class VII - Lily")).not.toBeInTheDocument();
      expect(screen.queryByText("Class I - A")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Reset filters"));
    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(screen.getByText("Class I - A")).toBeInTheDocument();
    });
  });

  test("persists applied filters to localStorage and auto-applies them when returning", async () => {
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });

    const firstRender = renderPage();

    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
    });

    // Apply Section filter ("Rose") and Search query ("Equations")
    fireEvent.click(screen.getByText("All sections"));
    await waitFor(() => {
      expect(screen.getByText("Rose")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Rose"));

    const searchBox = screen.getByLabelText("Search teacher or topic");
    fireEvent.change(searchBox, { target: { value: "Equations" } });

    await waitFor(() => {
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.queryByText("Class VII - Lily")).not.toBeInTheDocument();
    });

    const savedRaw = window.localStorage.getItem("dlf_lesson_plan_filters_v1_teacher-1");
    expect(savedRaw).toBeTruthy();
    expect(JSON.parse(savedRaw)).toMatchObject({
      filterSections: ["Rose"],
      searchQuery: "Equations",
    });

    // Unmount and re-mount (simulate navigating away and coming back)
    firstRender.unmount();
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.queryByText("Class VII - Lily")).not.toBeInTheDocument();
      expect(screen.queryByText("Class I - A")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Search teacher or topic")).toHaveValue("Equations");
    });

    // Resetting clears persisted storage
    fireEvent.click(screen.getByText("Reset filters"));
    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(window.localStorage.getItem("dlf_lesson_plan_filters_v1_teacher-1")).toBeNull();
    });
  });

  test("supports multi-selecting classes, sections, and subjects simultaneously", async () => {
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.getByText("Class I - A")).toBeInTheDocument();
    });

    const clickDropdownOption = (label) => {
      const optEl = screen
        .getAllByText(label)
        .find((el) => Boolean(el.closest(".shadow-xl")));
      expect(optEl).toBeTruthy();
      fireEvent.click(optEl);
    };

    // Select both Class I and Class VII
    fireEvent.click(screen.getByText("All classes"));
    await waitFor(() => {
      expect(
        screen.getAllByText("Class I").some((el) => Boolean(el.closest(".shadow-xl")))
      ).toBe(true);
    });
    clickDropdownOption("Class I");
    clickDropdownOption("Class VII");
    fireEvent.mouseDown(document.body);

    // Select multiple sections: A and Rose (hides Lily)
    fireEvent.click(screen.getByText("All sections"));
    await waitFor(() => {
      expect(
        screen.getAllByText("Rose").some((el) => Boolean(el.closest(".shadow-xl")))
      ).toBe(true);
    });
    clickDropdownOption("A");
    clickDropdownOption("Rose");
    fireEvent.mouseDown(document.body);

    // Select multiple subjects: Art and Mathematics (hides Science)
    fireEvent.click(screen.getByText("All subjects"));
    await waitFor(() => {
      expect(
        screen.getAllByText("Mathematics").some((el) => Boolean(el.closest(".shadow-xl")))
      ).toBe(true);
    });
    clickDropdownOption("Art");
    clickDropdownOption("Mathematics");
    fireEvent.mouseDown(document.body);

    await waitFor(() => {
      expect(screen.getByText("Class I - A")).toBeInTheDocument();
      expect(screen.getByText("Class VII - Rose")).toBeInTheDocument();
      expect(screen.queryByText("Class VII - Lily")).not.toBeInTheDocument();
      expect(screen.getByText("Linear Equations")).toBeInTheDocument();
      expect(screen.queryByText("Light, shadows and reflections")).not.toBeInTheDocument();
    });

    const saved = JSON.parse(
      window.localStorage.getItem("dlf_lesson_plan_filters_v1_teacher-1")
    );
    expect(saved.filterClassIds).toEqual(["cls-1", "cls-7"]);
    expect(saved.filterSections).toEqual(["A", "Rose"]);
    expect(saved.filterSubjects).toEqual(["Art", "Mathematics"]);
  });

  test("unassigned Teacher/Observer/OT is gated to Self-Assignment screen and submits Class+Section+Subject request", async () => {
    fetchMyLessonPlanAssignmentsApi.mockResolvedValue({
      success: true,
      approved: [],
      pendingAdd: [],
      pendingRemove: [],
      denied: [],
      counts: { approved: 0, pendingAdd: 0, pendingRemove: 0, denied: 0 },
    });
    getUserId.mockReturnValue({
      id: "obs-1",
      name: "Meenakshi Senior",
      access: "Observer",
      isDualRole: true,
      designation: "Senior Coordinator",
    });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/Self-Assign Class, Section & Subject/i)).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/Assign Your Classes, Sections, and Subjects to Unlock Lesson Plans/i)
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Approved Assignments/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pending Requests \(0\)/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Upload Lesson Plan/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Light, shadows and reflections")).not.toBeInTheDocument();

    // Select BOTH Class VII and Class I simultaneously, pick multiple sections and subjects
    fireEvent.click(screen.getByRole("button", { name: /Class VII/i }));
    fireEvent.click(screen.getByRole("button", { name: /Class I$/i }));
    fireEvent.click(screen.getByText("Section Lily"));
    fireEvent.click(screen.getByText("Section Rose"));
    fireEvent.click(screen.getByText("Science"));
    fireEvent.click(screen.getByText("Section A"));
    fireEvent.click(screen.getByText("Art"));
    fireEvent.click(screen.getByRole("button", { name: /Submit for Admin Approval/i }));

    await waitFor(() => {
      expect(requestLessonPlanAssignmentsApi).toHaveBeenCalledWith({
        requestType: "add",
        items: [
          { classId: "cls-7", section: "Lily", subject: "Science" },
          { classId: "cls-7", section: "Rose", subject: "Science" },
          { classId: "cls-1", section: "A", subject: "Art" },
        ],
      });
    });
  });

  test("approved non-admin sees ONLY their approved Class+Section+Subject slots and can open My Classes modal", async () => {
    fetchMyLessonPlanAssignmentsApi.mockResolvedValue({
      success: true,
      approved: [
        { _id: "a2", classId: "cls-7", className: "Class VII", section: "Lily", subject: "Science" },
      ],
      pendingAdd: [],
      pendingRemove: [],
      denied: [],
      counts: { approved: 1, pendingAdd: 0, pendingRemove: 0, denied: 0 },
    });
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Class VII - Lily")).toBeInTheDocument();
      expect(screen.getByText("Light, shadows and reflections")).toBeInTheDocument();
    });
    // Unapproved Class I & Rose/Mathematics should not render
    expect(screen.queryByText("Class I - A")).not.toBeInTheDocument();
    expect(screen.queryByText("Class VII - Rose")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /My Classes \(1\)/i })).toBeInTheDocument();
  });

  test("Admin Approve & Reject collapses a teacher's multi-slot submission into 1 grouped row, supports Modify modal, and approves all in one click", async () => {
    getUserId.mockReturnValue({ id: "admin-1", name: "Principal Admin", access: "Superadmin" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });
    fetchAdminAssignmentQueueApi.mockResolvedValue({
      success: true,
      rawPendingCount: 3,
      pendingRequests: [
        {
          _id: "req-1",
          requestIds: ["req-1", "req-2"],
          duplicateCount: 2,
          requestType: "add",
          classId: "cls-7",
          className: "Class VII",
          section: "Rose",
          subject: "Science",
          requestedAt: "2026-12-16T10:00:00.000Z",
          user: {
            _id: "teacher-1",
            name: "Pooja Verma",
            employeeId: "EMP101",
            roleLabel: "Teacher",
            teamLabel: "TGT Science | HOD Science",
          },
        },
        {
          _id: "req-3",
          requestIds: ["req-3"],
          duplicateCount: 1,
          requestType: "add",
          classId: "cls-7",
          className: "Class VII",
          section: "Lily",
          subject: "Mathematics",
          requestedAt: "2026-12-16T10:00:00.000Z",
          user: {
            _id: "teacher-1",
            name: "Pooja Verma",
            employeeId: "EMP101",
            roleLabel: "Teacher",
            teamLabel: "TGT Science | HOD Science",
          },
        },
      ],
      teachers: [
        {
          _id: "teacher-1",
          name: "Pooja Verma",
          employeeId: "EMP101",
          roleLabel: "Teacher",
          approvedCount: 0,
          approvedSlots: [],
        },
      ],
      classDetails: MOCK_CLASSES,
    });

    renderPage("/lesson-plans/approvals");

    await waitFor(() => {
      expect(screen.getByText("Approve & Reject Teacher Class Assignments")).toBeInTheDocument();
      // Collapsed into ONE grouped row for Pooja Verma
      expect(screen.getAllByText("Pooja Verma")).toHaveLength(1);
      expect(screen.getByText("1 Pending Request (3 slots)")).toBeInTheDocument();
      expect(screen.getByText("Assign (2)")).toBeInTheDocument();
      expect(screen.getByText(/Includes repeat submission \(2x\)/i)).toBeInTheDocument();
    });

    // Click Modify -> opens pre-filled modal & saves + approves
    fireEvent.click(screen.getByRole("button", { name: /^Modify$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Modify Class Request — Pooja Verma/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Save & Approve Selection/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Save & Approve Selection/i }));
    await waitFor(() => {
      expect(modifyPendingAssignmentRequestApi).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "teacher-1",
          requestType: "add",
          approveNow: true,
        })
      );
    });

    // Direct 1-click Approve approves all pending IDs for that teacher row
    fireEvent.click(screen.getByRole("button", { name: /^Approve$/i }));
    await waitFor(() => {
      expect(reviewLessonPlanAssignmentApi).toHaveBeenCalledWith({
        requestIds: ["req-1", "req-2", "req-3"],
        decision: "approve",
      });
    });
  });

  test("Admin Approve & Reject keeps approved requests visible in Approved tab and supports Revoke / Denied tabs", async () => {
    getUserId.mockReturnValue({ id: "admin-1", name: "Principal Admin", access: "Superadmin" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });
    fetchAdminAssignmentQueueApi.mockResolvedValue({
      success: true,
      rawPendingCount: 0,
      pendingRequests: [],
      approvedRequests: [
        {
          _id: "teacher-1::approved",
          userId: "teacher-1",
          status: "approved",
          requestType: "add",
          source: "self_request",
          reviewedByName: "Principal Admin",
          latestReviewedAt: "2026-12-16T10:05:00.000Z",
          user: {
            _id: "teacher-1",
            name: "Pooja Verma",
            employeeId: "EMP101",
            roleLabel: "Teacher",
            teamLabel: "TGT Science",
          },
          items: [
            { classId: "cls-7", className: "Class VII", section: "Rose", subject: "Science" },
            { classId: "cls-7", className: "Class VII", section: "Lily", subject: "Mathematics" },
          ],
        },
      ],
      deniedRequests: [
        {
          _id: "teacher-2::denied::add",
          userId: "teacher-2",
          status: "denied",
          requestType: "add",
          reviewNote: "Wrong section",
          reviewedByName: "Principal Admin",
          latestReviewedAt: "2026-12-16T09:50:00.000Z",
          user: {
            _id: "teacher-2",
            name: "Rahul Nair",
            employeeId: "EMP202",
            roleLabel: "Observer",
            teamLabel: "Senior Wing",
          },
          items: [
            { classId: "cls-1", className: "Class I", section: "A", subject: "English" },
          ],
        },
      ],
      teachers: [
        {
          _id: "teacher-1",
          name: "Pooja Verma",
          employeeId: "EMP101",
          roleLabel: "Teacher",
          approvedCount: 2,
          approvedSlots: [
            { classId: "cls-7", className: "Class VII", section: "Rose", subject: "Science" },
            { classId: "cls-7", className: "Class VII", section: "Lily", subject: "Mathematics" },
          ],
        },
      ],
      classDetails: MOCK_CLASSES,
    });

    renderPage("/lesson-plans/approvals");

    await waitFor(() => {
      // Automatically lands on Approved tab when pending is 0 and approved exists
      expect(screen.getByRole("tab", { name: /Approved \(1\)/i })).toHaveAttribute(
        "aria-selected",
        "true"
      );
      expect(screen.getByText("Approved (2)")).toBeInTheDocument();
      expect(screen.getAllByText("Pooja Verma").length).toBeGreaterThanOrEqual(1);
    });

    // Clicking Revoke calls updateTeacherAssignmentsByAdminApi with empty replace
    fireEvent.click(screen.getByRole("button", { name: /^Revoke$/i }));
    await waitFor(() => {
      expect(updateTeacherAssignmentsByAdminApi).toHaveBeenCalledWith("teacher-1", {
        action: "replace",
        items: [],
      });
    });

    // Switch to Denied tab -> displays Rahul Nair with Re-Approve
    fireEvent.click(screen.getByRole("tab", { name: /Denied \(1\)/i }));
    await waitFor(() => {
      expect(screen.getByText("Rahul Nair")).toBeInTheDocument();
      expect(screen.getAllByText("Denied (1)").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByRole("button", { name: /Re-Approve/i })).toBeInTheDocument();
    });
  });

  test("Admin Teacher Monitoring view displays regularity <80%, previews warning template, and dispatches alerts without PIN", async () => {
    getUserId.mockReturnValue({ id: "admin-1", name: "Principal Admin", access: "Superadmin" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });
    fetchLessonPlanMonitoringAnalyticsApi.mockResolvedValue({
      threshold: 80,
      warningNotificationsEnabled: true,
      weeks: [
        {
          weekKey: CURRENT_WEEK.weekKey,
          weekNumber: CURRENT_WEEK.weekNumber,
          label: CURRENT_WEEK.label,
          spanLabel: CURRENT_WEEK.spanLabel,
        },
      ],
      summary: {
        regularTeachers: 0,
        monitoredTeachers: 1,
        belowThresholdTeachers: 1,
        overallComplianceRate: 50,
        totalUploadedSlots: 1,
        totalExpectedSlots: 2,
        unassignedTeachers: 0,
        alertsSentCount: 0,
      },
      teachers: [
        {
          teacher: {
            _id: "teacher-1",
            name: "Pooja Verma",
            employeeId: "EMP101",
            roleLabel: "Teacher",
            teamLabel: "TGT Science",
          },
          activeSlotsCount: 2,
          activeSlots: [
            { classId: "cls-7", className: "Class VII", section: "Lily", subject: "Science" },
            { classId: "cls-7", className: "Class VII", section: "Rose", subject: "Science" },
          ],
          expectedSlots: 2,
          uploadedSlots: 1,
          missedSlots: 1,
          complianceRate: 50,
          belowThreshold: true,
          tier: "attention",
          weeklyBreakdown: [
            { weekKey: CURRENT_WEEK.weekKey, weekNumber: CURRENT_WEEK.weekNumber, expected: 2, uploaded: 1, rate: 50 },
          ],
          missingDetails: [
            { weekKey: CURRENT_WEEK.weekKey, weekLabel: CURRENT_WEEK.label, classId: "cls-7", className: "Class VII", section: "Rose", subject: "Science" },
          ],
          lastAlertSentAt: null,
        },
      ],
    });

    renderPage("/lesson-plans/monitoring");

    await waitFor(() => {
      expect(screen.getByText("Teacher Weekly Planner Monitoring & Regularity")).toBeInTheDocument();
      expect(screen.getByText("50% Behind (<80%)")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Preview Warning Email/i }));
    await waitFor(() => {
      expect(previewComplianceWarningEmailApi).toHaveBeenCalled();
      expect(screen.getByTitle("Weekly Warning Email Preview")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Notify Below 80% \(1\)/i }));
    await waitFor(() => {
      expect(sendComplianceWarningEmailsApi).toHaveBeenCalled();
    });
  });

  test("Teacher Monitoring uses dynamic percentage threshold and pauses Notify buttons when warnings are off", async () => {
    getUserId.mockReturnValue({ id: "admin-1", name: "Principal Admin", access: "Superadmin" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });
    fetchLessonPlanMonitoringAnalyticsApi.mockResolvedValue({
      threshold: 75,
      warningNotificationsEnabled: false,
      weeks: [
        {
          weekKey: CURRENT_WEEK.weekKey,
          weekNumber: CURRENT_WEEK.weekNumber,
          label: CURRENT_WEEK.label,
          spanLabel: CURRENT_WEEK.spanLabel,
        },
      ],
      summary: {
        regularTeachers: 0,
        monitoredTeachers: 1,
        belowThresholdTeachers: 1,
        overallComplianceRate: 50,
        totalUploadedSlots: 1,
        totalExpectedSlots: 2,
        unassignedTeachers: 0,
        alertsSentCount: 0,
      },
      teachers: [
        {
          teacher: {
            _id: "teacher-1",
            name: "Pooja Verma",
            employeeId: "EMP101",
            roleLabel: "Teacher",
            teamLabel: "TGT Science",
          },
          activeSlotsCount: 2,
          activeSlots: [],
          expectedSlots: 2,
          uploadedSlots: 1,
          missedSlots: 1,
          complianceRate: 50,
          belowThreshold: true,
          tier: "attention",
          weeklyBreakdown: [],
          missingDetails: [],
          lastAlertSentAt: null,
        },
      ],
    });

    renderPage("/lesson-plans/monitoring");

    await waitFor(() => {
      expect(screen.getByText(/Warning Notifications Paused:/i)).toBeInTheDocument();
      expect(screen.getByText("50% Behind (<75%)")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: /Notify Below 75% \(1\)/i })).toBeDisabled();
  });

  test("LessonPlanPreviewDrawer opens .doc/.docx as converted PDF iframe or visual docx-preview page viewer", async () => {
    const { renderAsync } = require("docx-preview");
    fetchLessonPlanPreviewPdfBlobApi.mockResolvedValueOnce(
      new Blob(["%PDF-1.4"], { type: "application/pdf" })
    );

    const { rerender } = render(
      <LessonPlanPreviewDrawer
        open
        plan={{
          _id: "lp-doc-1",
          topic: "Optics Weekly Plan",
          classId: "cls-7",
          className: "Class VII",
          sections: ["Rose"],
          subject: "Science",
          weekNumber: 20,
          periods: 3,
          createdBy: { name: "Pooja Verma" },
          file: {
            originalName: "optics-plan.doc",
            fileType: "doc",
            size: 18432,
          },
        }}
        classDetails={MOCK_CLASSES}
        onClose={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(fetchLessonPlanPreviewPdfBlobApi).toHaveBeenCalledWith("lp-doc-1");
      expect(screen.getByTitle("optics-plan.doc")).toBeInTheDocument();
    });

    // When LibreOffice PDF endpoint is unavailable on host, .docx opens directly in OfficeDocumentViewer (docx-preview)
    fetchLessonPlanPreviewPdfBlobApi.mockRejectedValueOnce(new Error("Unavailable"));
    fetchLessonPlanFileBlobApi.mockResolvedValueOnce(
      new Blob(["PK\x03\x04mock"], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      })
    );

    rerender(
      <LessonPlanPreviewDrawer
        open
        plan={{
          _id: "lp-docx-2",
          topic: "Motion Weekly Plan",
          classId: "cls-7",
          className: "Class VII",
          sections: ["Rose"],
          subject: "Science",
          weekNumber: 21,
          periods: 4,
          createdBy: { name: "Pooja Verma" },
          file: {
            originalName: "motion-plan.docx",
            fileType: "docx",
            size: 24576,
          },
        }}
        classDetails={MOCK_CLASSES}
        onClose={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(fetchLessonPlanFileBlobApi).toHaveBeenCalledWith("lp-docx-2", false);
      expect(screen.getAllByText("motion-plan.docx").length).toBeGreaterThanOrEqual(1);
      expect(renderAsync).toHaveBeenCalled();
    });
  });

  test("Upload tab shows Comment button beside View, Download, and Edit and opens timeline", async () => {
    getUserId.mockReturnValue({ id: "teacher-1", name: "Pooja Verma", access: "Teacher" });
    usePermissions.mockReturnValue({
      canPerform: () => true,
    });
    fetchLessonPlanCommentsApi.mockResolvedValue([
      {
        _id: "c1",
        text: "Please add reflection questions for period 3.",
        authorName: "Arti Suri",
        authorRole: "Observer",
        createdAt: "2026-12-22T09:00:00.000Z",
      },
    ]);

    renderPage("/lesson-plans/upload");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Comment$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^View$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Download$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Edit$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Comment$/i }));

    await waitFor(() => {
      expect(screen.getByText("Comment Timeline")).toBeInTheDocument();
      expect(screen.getByText("Please add reflection questions for period 3.")).toBeInTheDocument();
      expect(screen.getByText("Arti Suri")).toBeInTheDocument();
    });
  });

  test("Preview Drawer shows Comment button with Edit, Delete, Download and posts chronological timeline replies", async () => {
    const firstComment = {
      _id: "c-1",
      text: "Initial coordinator feedback added.",
      authorName: "Arti Suri",
      authorRole: "Observer",
      createdAt: "2026-12-22T09:00:00.000Z",
    };
    const secondComment = {
      _id: "c-2",
      text: "Updated worksheet attached for Class VII.",
      authorName: "Pooja Verma",
      authorRole: "Teacher",
      createdAt: "2026-12-22T10:30:00.000Z",
    };

    fetchLessonPlanCommentsApi.mockResolvedValue([firstComment]);
    addLessonPlanCommentApi.mockResolvedValue({
      success: true,
      message: "Comment added to lesson plan timeline.",
      data: {
        comment: secondComment,
        comments: [firstComment, secondComment],
      },
    });

    const onPlanUpdated = jest.fn();
    render(
      <LessonPlanPreviewDrawer
        open
        plan={{
          _id: "lp-1",
          topic: "Light, shadows and reflections",
          classId: "cls-7",
          className: "Class VII",
          sections: ["Lily"],
          subject: "Science",
          weekNumber: 50,
          periods: 5,
          createdBy: { name: "Pooja Verma" },
          comments: [firstComment],
          file: {
            originalName: "Class VII Lily Science W50.pdf",
            fileType: "pdf",
            size: 102400,
          },
        }}
        canEdit
        canDelete
        classDetails={MOCK_CLASSES}
        onPlanUpdated={onPlanUpdated}
        onClose={jest.fn()}
      />
    );

    const commentBtn = await screen.findByRole("button", { name: /Comment \(1\)/i });
    expect(screen.getByRole("button", { name: /^Edit$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Delete$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Download$/i })).toBeInTheDocument();

    fireEvent.click(commentBtn);

    await waitFor(() => {
      expect(screen.getByText("Comment Timeline")).toBeInTheDocument();
      expect(screen.getByText("Initial coordinator feedback added.")).toBeInTheDocument();
    });

    const input = screen.getByLabelText("Lesson plan comment");
    fireEvent.change(input, {
      target: { value: "Updated worksheet attached for Class VII." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Post Comment/i }));

    await waitFor(() => {
      expect(addLessonPlanCommentApi).toHaveBeenCalledWith(
        "lp-1",
        "Updated worksheet attached for Class VII."
      );
      expect(screen.getByText("Updated worksheet attached for Class VII.")).toBeInTheDocument();
      expect(onPlanUpdated).toHaveBeenCalled();
    });
  });
});

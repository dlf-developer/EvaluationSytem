import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import LessonPlansPage from "./LessonPlansPage";
import { buildWeekDescriptor } from "./lessonPlanUtils";
import {
  fetchClassDetailsForLessonPlansApi,
  fetchLessonPlansApi,
  fetchLessonPlanFileBlobApi,
  fetchLessonPlanPreviewApi,
  deleteLessonPlanApi,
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

jest.mock("../../redux/lessonPlansApi", () => ({
  fetchClassDetailsForLessonPlansApi: jest.fn(),
  fetchLessonPlansApi: jest.fn(),
  createLessonPlanApi: jest.fn(),
  updateLessonPlanApi: jest.fn(),
  deleteLessonPlanApi: jest.fn(),
  fetchLessonPlanFileBlobApi: jest.fn(),
  fetchLessonPlanPreviewApi: jest.fn(),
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
    fetchLessonPlanFileBlobApi.mockResolvedValue(new Blob(["%PDF-1.4"], { type: "application/pdf" }));
    deleteLessonPlanApi.mockResolvedValue({ success: true });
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

    // Open own plan -> Edit visible, Delete NOT visible
    fireEvent.click(screen.getByText("Light, shadows and reflections"));
    await waitFor(() => {
      expect(screen.getByText("Warm-up activity with mirrors.")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Edit/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download/i })).toBeInTheDocument();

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
      expect(screen.getByText("Visual")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Upload Plan/i })).toBeInTheDocument();
    });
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
});

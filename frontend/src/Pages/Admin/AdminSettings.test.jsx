import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import AdminSettings from "./AdminSettings";
import {
  fetchAdminSettingsApi,
  updateAdminSettingsApi,
} from "../../redux/settingsApi";
import { getUserId } from "../../Utils/auth";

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

jest.mock("../../Utils/auth", () => ({
  getUserId: jest.fn(),
}));

jest.mock("../../redux/settingsApi", () => ({
  fetchAdminSettingsApi: jest.fn(),
  updateAdminSettingsApi: jest.fn(),
}));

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

const renderAdminSettings = () =>
  render(
    <MemoryRouter>
      <AdminSettings />
    </MemoryRouter>
  );

describe("AdminSettings page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getUserId.mockReturnValue({
      id: "admin-1",
      name: "Principal Admin",
      access: "Superadmin",
    });
    fetchAdminSettingsApi.mockResolvedValue({
      lessonPlanWarningEnabled: false,
      lessonPlanComplianceThreshold: 80,
      updatedAt: null,
      updatedBy: null,
    });
    updateAdminSettingsApi.mockResolvedValue({
      success: true,
      message: "Admin Settings saved successfully.",
      data: {
        lessonPlanWarningEnabled: true,
        lessonPlanComplianceThreshold: 75,
        updatedAt: "2026-12-28T15:00:00.000Z",
        updatedBy: { name: "Principal Admin" },
      },
    });
  });

  test("blocks non-Superadmin roles with Access Restricted message", () => {
    getUserId.mockReturnValue({
      id: "teacher-1",
      name: "Teacher User",
      access: "Teacher",
    });
    renderAdminSettings();

    expect(screen.getByText("Access Restricted")).toBeInTheDocument();
    expect(fetchAdminSettingsApi).not.toHaveBeenCalled();
  });

  test("loads paused-by-default config, allows switching On/Off and updating percentage", async () => {
    renderAdminSettings();

    const toggle = await screen.findByRole("switch", {
      name: /Enable Lesson Planner Warning Notifications/i,
    });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    const pctInput = screen.getByLabelText(
      /Minimum Weekly Upload Compliance Percentage/i
    );
    expect(pctInput).toHaveValue(80);

    const saveBtn = screen.getByRole("button", { name: /Save Configuration/i });
    expect(saveBtn).toBeDisabled();

    // Toggle switch On and select 75% quick preset
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("button", { name: "75%" }));
    expect(pctInput).toHaveValue(75);
    expect(saveBtn).toBeEnabled();

    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(updateAdminSettingsApi).toHaveBeenCalledWith({
        lessonPlanWarningEnabled: true,
        lessonPlanComplianceThreshold: 75,
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Warnings Active (75%)")).toBeInTheDocument();
    });
  });

  test("validates percentage range 1-100 and prevents invalid save", async () => {
    renderAdminSettings();

    const pctInput = await screen.findByLabelText(
      /Minimum Weekly Upload Compliance Percentage/i
    );
    fireEvent.change(pctInput, { target: { value: "120" } });

    expect(
      screen.getByText("Threshold percentage must be between 1% and 100%.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Save Configuration/i })
    ).toBeDisabled();
  });
});

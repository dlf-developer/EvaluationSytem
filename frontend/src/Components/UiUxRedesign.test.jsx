import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { MemoryRouter } from "react-router-dom";

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPut = jest.fn();
const mockDelete = jest.fn();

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
    delete: (...args) => mockDelete(...args),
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
    ({ children, as, ...props }) => {
      const Tag = typeof as === "string" ? as : DefaultTag;
      const safe = {};
      Object.keys(props).forEach((k) => {
        if (k === "onClick" || k === "className" || k === "style" || k === "title") {
          safe[k] = props[k];
        }
      });
      return React.createElement(Tag, safe, children);
    };
  return {
    Box: passthrough("div"),
    Flex: passthrough("div"),
    Heading: passthrough("h2"),
    Text: passthrough("p"),
    Tag: passthrough("span"),
    Stack: passthrough("div"),
    Button: passthrough("button"),
    HStack: passthrough("div"),
    Badge: passthrough("span"),
  };
});

jest.mock("./SmartTable", () => {
  const React = require("react");
  return ({ title, data = [], columns = [] }) =>
    React.createElement(
      "div",
      { "data-testid": "smart-table" },
      React.createElement("h3", null, title),
      data.map((row) =>
        React.createElement(
          "div",
          { key: row._id || row.className, "data-testid": `row-${row.className}` },
          columns.map((col) =>
            React.createElement(
              "div",
              { key: col.key },
              col.render ? col.render(row[col.dataIndex], row) : row[col.dataIndex]
            )
          )
        )
      )
    );
});

import ModernRadioGroup from "./ModernRadioGroup";
import { Form, Input, Password } from "./UI";
import ClassSectionPage from "../Pages/Admin/ClassSectionPage";
import { getClassSectionColumns } from "./SmartTable/tableColumns";
import userReducer from "../redux/userSlice";

const makeStore = () =>
  configureStore({
    reducer: {
      user: userReducer,
    },
  });

describe("Redesigned UI/UX components", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({
      data: {
        success: true,
        classDetails: [
          {
            _id: "cls_1",
            className: "Class Foundation",
            sections: [{ name: "Lily" }, { name: "Lotus" }],
            subjects: [
              { name: "English" },
              { name: "Hindi" },
              { name: "Maths" },
              { name: "EVS" },
              { name: "Art" },
              { name: "Music" },
              { name: "Fitness" },
              { name: "Swimming" },
            ],
            createdAt: "2026-11-20T00:00:00.000Z",
          },
        ],
      },
    });
    mockPost.mockResolvedValue({
      data: { success: true, message: "Class created successfully!" },
    });
  });

  test("ModernRadioGroup sets unique group names, semantic tones, and triggers callbacks", () => {
    const onChange = jest.fn();
    const onCustomChange = jest.fn();

    render(
      <div>
        <ModernRadioGroup value="Yes" onChange={onChange} onCustomChange={onCustomChange} />
        <ModernRadioGroup value="No" onChange={jest.fn()} />
      </div>
    );

    const groups = screen.getAllByRole("radiogroup");
    expect(groups).toHaveLength(2);

    const radios = screen.getAllByRole("radio");
    // Distinct auto-generated names keep multiple questions independent
    expect(radios[0].getAttribute("name")).not.toBe(radios[4].getAttribute("name"));
    expect(radios[0].checked).toBe(true);

    const yesLabel = radios[0].closest("label");
    const noLabel = radios[1].closest("label");
    expect(yesLabel.getAttribute("data-tone")).toBe("positive");
    expect(noLabel.getAttribute("data-tone")).toBe("negative");

    fireEvent.click(radios[1]);
    expect(onChange).toHaveBeenCalledWith("No");
    expect(onCustomChange).toHaveBeenCalledWith("No");
  });

  test("Password input exposes accessible visibility toggle button", () => {
    render(<Password placeholder="Create secure password" />);
    const input = screen.getByPlaceholderText("Create secure password");
    const toggleBtn = screen.getByRole("button", { name: /show password/i });

    expect(input.type).toBe("password");
    expect(toggleBtn.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggleBtn);
    expect(input.type).toBe("text");
    expect(
      screen.getByRole("button", { name: /hide password/i }).getAttribute("aria-pressed")
    ).toBe("true");
  });

  test("ClassSectionPage opens Add Class modal, adds sections & subjects cleanly, and submits", async () => {
    const store = makeStore();
    render(
      <Provider store={store}>
        <MemoryRouter>
          <ClassSectionPage />
        </MemoryRouter>
      </Provider>
    );

    // Wait for initial fetched class row
    await waitFor(() => {
      expect(screen.getByText("Class Foundation")).toBeInTheDocument();
    });

    // Subjects > 7 show capped summary (+2 more for 8 subjects)
    expect(screen.getByText("+2 more")).toBeInTheDocument();

    // Open Add Class modal
    fireEvent.click(screen.getByRole("button", { name: /Add Class/i }));

    fireEvent.change(screen.getByPlaceholderText("e.g. Class 10"), {
      target: { value: "Class 5" },
    });

    const sectionInput = screen.getByPlaceholderText("e.g. Lily, A");
    fireEvent.change(sectionInput, { target: { value: "A, B" } });
    fireEvent.keyDown(sectionInput, { key: "Enter" });

    const subjectInput = screen.getByPlaceholderText("e.g. English, Maths");
    fireEvent.change(subjectInput, { target: { value: "Physics, Chemistry" } });
    fireEvent.keyDown(subjectInput, { key: "Enter" });

    fireEvent.click(screen.getByRole("button", { name: /Create Class/i }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith("/class/create", {
        className: "Class 5",
        sections: [{ name: "A" }, { name: "B" }],
        subjects: [{ name: "Physics" }, { name: "Chemistry" }],
      })
    );

    const cols = getClassSectionColumns({
      onEdit: jest.fn(),
      onDelete: jest.fn(),
    });
    expect(cols).toHaveLength(4);
  });

  test("Email inputs automatically strip leading, trailing, and pasted whitespace", () => {
    const handleFinish = jest.fn();
    render(
      <Form onFinish={handleFinish}>
        <Form.Item name="email" label="Email Address">
          <Input placeholder="user@dlps.co.in" />
        </Form.Item>
        <Input type="email" placeholder="standalone-email" />
      </Form>
    );

    const formEmail = screen.getByPlaceholderText("user@dlps.co.in");
    fireEvent.change(formEmail, { target: { value: "  anita.sharma@dlps.co.in   " } });
    expect(formEmail.value).toBe("anita.sharma@dlps.co.in");

    const standaloneEmail = screen.getByPlaceholderText("standalone-email");
    fireEvent.change(standaloneEmail, { target: { value: "   admin@dlps.co.in  " } });
    expect(standaloneEmail.value).toBe("admin@dlps.co.in");
  });
});

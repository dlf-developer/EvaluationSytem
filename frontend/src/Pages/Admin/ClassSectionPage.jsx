import React, { useEffect, useState, useMemo } from "react";
import { Form, Input, Button, Select, message, Spin, Modal } from "../../Components/UI";
import { Pencil, Plus, Save, X } from "lucide-react";
import {
  CReateClassSection,
  deleteCreateClassSection,
  getCreateClassSection,
  updateCreateClassSection,
} from "../../redux/userSlice";
import { useDispatch } from "react-redux";
import { Box, Flex, Heading } from "@chakra-ui/react";
import SmartTable from "../../Components/SmartTable";
import { getClassSectionColumns } from "../../Components/SmartTable/tableColumns";

const extractItemName = (item) =>
  typeof item === "string" ? item.trim() : String(item?.name || "").trim();

const dedupeStrings = (items = []) => {
  const seen = new Set();
  const result = [];
  items.forEach((raw) => {
    const cleaned = extractItemName(raw);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  });
  return result;
};

/**
 * Simple, clutter-free input + Add button with removable pills underneath.
 */
function SimpleTagInput({
  value = [],
  onChange,
  placeholder = "Enter name",
  tone = "stone",
}) {
  const [draft, setDraft] = useState("");
  const items = useMemo(() => (Array.isArray(value) ? value : []), [value]);
  const isEmerald = tone === "emerald";

  const commitTokens = (rawText) => {
    const tokens = String(rawText || "")
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    const existingKeys = new Set(items.map((item) => item.toLowerCase()));
    const next = [...items];
    tokens.forEach((token) => {
      const key = token.toLowerCase();
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        next.push(token);
      }
    });
    onChange?.(next);
    setDraft("");
  };

  const handleKeyDown = (e) => {
    if (e.nativeEvent?.isComposing) return;
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (draft.trim()) {
        commitTokens(draft);
      }
    }
  };

  return (
    <div>
      <div className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (draft.trim()) {
              commitTokens(draft);
            }
          }}
          placeholder={placeholder}
        />
        <Button
          type="default"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => commitTokens(draft)}
          disabled={!draft.trim()}
          size="middle"
          className="shrink-0"
        >
          Add
        </Button>
      </div>

      {items.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          {items.map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md text-xs font-medium border ${
                isEmerald
                  ? "bg-[#4A6741]/10 text-[#1a4d2e] border-[#4A6741]/25"
                  : "bg-[#F5F0E8] text-[#2D2A26] border-[#E5DFD3]"
              }`}
            >
              <span>{item}</span>
              <button
                type="button"
                onClick={() => onChange?.(items.filter((_, i) => i !== idx))}
                aria-label={`Remove ${item}`}
                style={{ transform: "none" }}
                className="inline-flex h-4 w-4 items-center justify-center rounded text-stone-400 hover:bg-stone-200/70 hover:text-stone-700 focus:outline-none"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ClassSectionPage() {
  const [newData, setNewData] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [copySourceId, setCopySourceId] = useState(undefined);

  const [form] = Form.useForm();
  const dispatch = useDispatch();

  const fetchClassData = async () => {
    setIsLoading(true);
    try {
      const res = await dispatch(getCreateClassSection());
      if (res?.payload?.success) {
        setNewData(
          [...(res?.payload?.classDetails || [])].sort(
            (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
          )
        );
      } else {
        message.error("Failed to fetch class data.");
      }
    } catch {
      message.error("An error occurred while fetching class data.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchClassData();
  }, []);

  const copyOptions = useMemo(
    () =>
      newData.map((cls) => ({
        value: cls._id,
        label: cls.className,
      })),
    [newData]
  );

  const openCreateModal = () => {
    setEditingRecord(null);
    setCopySourceId(undefined);
    form.setFieldsValue({
      className: "",
      sections: [],
      subjects: [],
    });
    setIsModalOpen(true);
  };

  const openEditModal = (record) => {
    setEditingRecord(record);
    setCopySourceId(undefined);
    form.setFieldsValue({
      className: record.className || "",
      sections: dedupeStrings(record.sections || []),
      subjects: dedupeStrings(record.subjects || []),
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    setEditingRecord(null);
    setCopySourceId(undefined);
    form.resetFields();
  };

  const handleCopyFromClass = (selectedId) => {
    setCopySourceId(selectedId);
    if (!selectedId) return;
    const source = newData.find((c) => c._id === selectedId);
    if (!source) return;
    form.setFieldsValue({
      sections: dedupeStrings(source.sections || []),
      subjects: dedupeStrings(source.subjects || []),
    });
  };

  const handleModalSubmit = async (values) => {
    if (isSubmitting) return;
    const sections = dedupeStrings(values.sections || []);
    const subjects = dedupeStrings(values.subjects || []);

    if (sections.length === 0) {
      message.warning("Please add at least one section.");
      return;
    }
    if (subjects.length === 0) {
      message.warning("Please add at least one subject.");
      return;
    }

    setIsSubmitting(true);
    const data = {
      className: String(values.className || "").trim(),
      sections: sections.map((name) => ({ name })),
      subjects: subjects.map((name) => ({ name })),
    };

    try {
      if (editingRecord?._id) {
        const res = await dispatch(
          updateCreateClassSection({ id: editingRecord._id, data })
        ).unwrap();
        if (res?.success) {
          message.success(res.message || "Class updated successfully.");
          setIsModalOpen(false);
          setEditingRecord(null);
          form.resetFields();
          fetchClassData();
        } else {
          message.error(res?.message || "Failed to update class.");
        }
      } else {
        const response = await dispatch(CReateClassSection(data));
        if (response?.payload?.success) {
          message.success(response.payload.message || "Class created successfully.");
          setIsModalOpen(false);
          form.resetFields();
          setCopySourceId(undefined);
          fetchClassData();
        } else {
          message.error(response?.payload?.message || "Failed to create class.");
        }
      }
    } catch (err) {
      message.error(err?.message || "An error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const deleteClass = (record) => {
    Modal.confirm({
      title: `Delete "${record?.className}"?`,
      content: "This will remove the class along with its sections and subjects.",
      okText: "Delete",
      okType: "danger",
      cancelText: "Cancel",
      onOk: async () => {
        const res = await dispatch(deleteCreateClassSection(record?._id));
        if (res?.payload?.success) {
          fetchClassData();
          message.success(res?.payload?.message || "Class deleted successfully");
        } else {
          message.error(res?.payload?.message || "Server Error!");
        }
      },
    });
  };

  const columns = useMemo(
    () =>
      getClassSectionColumns({
        onEdit: openEditModal,
        onDelete: deleteClass,
      }),
    [newData]
  );

  const isEditing = Boolean(editingRecord?._id);

  return (
    <Box p={{ base: 4, md: 7 }} minH="calc(100vh - 72px)">
      {isLoading && (
        <Flex
          justify="center"
          align="center"
          position="fixed"
          top="0"
          left="0"
          w="100vw"
          h="100vh"
          bg="rgba(255, 255, 255, 0.72)"
          zIndex="9999"
        >
          <Spin size="large" />
        </Flex>
      )}

      {/* Clean Symmetric Header */}
      <div className="flex items-center justify-between gap-4 mb-5">
        <Heading
          as="h1"
          fontSize={{ base: "xl", md: "2xl" }}
          fontWeight="700"
          color="#2D2A26"
          letterSpacing="-0.015em"
        >
          Class & Sections Management
        </Heading>

        <Button
          type="primary"
          icon={<Plus className="w-4 h-4" />}
          onClick={openCreateModal}
          size="middle"
        >
          Add Class
        </Button>
      </div>

      {/* Full-Width Table */}
      <SmartTable
        title="Existing Classes"
        columns={columns}
        data={newData}
        loading={isLoading}
        rowKey="_id"
        pageSize={10}
      />

      {/* Unified Create / Edit Class Modal */}
      <Modal
        open={isModalOpen}
        onCancel={closeModal}
        centered
        width={540}
        destroyOnClose
        title={
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e] flex items-center justify-center shrink-0">
              {isEditing ? (
                <Pencil className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
            </div>
            <span className="text-base font-bold text-[#2D2A26]">
              {isEditing ? "Edit Class" : "Add Class"}
            </span>
          </div>
        }
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <Button onClick={closeModal} disabled={isSubmitting} size="middle">
              Cancel
            </Button>
            <Button
              type="primary"
              icon={isEditing ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              loading={isSubmitting}
              disabled={isSubmitting}
              onClick={() => form.submit()}
              size="middle"
            >
              {isEditing ? "Save Changes" : "Create Class"}
            </Button>
          </div>
        }
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleModalSubmit}
          initialValues={{ className: "", sections: [], subjects: [] }}
          className="pt-1"
        >
          <div
            className={`grid grid-cols-1 ${
              !isEditing && copyOptions.length > 0 ? "sm:grid-cols-2" : ""
            } gap-x-4`}
          >
            <Form.Item
              label="Class Name"
              name="className"
              rules={[{ required: true, message: "Please enter a class name" }]}
            >
              <Input placeholder="e.g. Class 10" />
            </Form.Item>

            {!isEditing && copyOptions.length > 0 && (
              <Form.Item label="Copy From Class">
                <Select
                  showSearch
                  allowClear
                  optionFilterProp="label"
                  placeholder="Optional"
                  value={copySourceId}
                  onChange={handleCopyFromClass}
                  options={copyOptions}
                />
              </Form.Item>
            )}
          </div>

          <Form.Item
            name="sections"
            label="Sections"
            rules={[{ required: true, message: "Add at least one section" }]}
          >
            <SimpleTagInput placeholder="e.g. Lily, A" tone="stone" />
          </Form.Item>

          <Form.Item
            name="subjects"
            label="Subjects"
            rules={[{ required: true, message: "Add at least one subject" }]}
          >
            <SimpleTagInput placeholder="e.g. English, Maths" tone="emerald" />
          </Form.Item>
        </Form>
      </Modal>
    </Box>
  );
}

export default ClassSectionPage;

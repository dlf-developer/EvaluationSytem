import React, { useEffect, useState } from "react";
import {
  Box,
  SimpleGrid,
  Flex,
  Heading,
  Text,
  Badge,
  Progress,
  Divider,
  Tag,
  HStack,
} from "@chakra-ui/react";
import {
  LayoutDashboard,
  ClipboardCheck,
  BookOpen,
  Award,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  CheckCircleOutlined,
  FileDoneOutlined,
  UserOutlined,
  TrophyOutlined,
  ReloadOutlined,
  CalendarOutlined,
  FilterOutlined,
} from "../../Components/UI/Icons";
import {
  Button,
  Select,
  Spin,
  Table,
  message,
} from "../../Components/UI";
import LessonPlanAnalyticsPanel from "./LessonPlanAnalyticsPanel";
import BestPracticeAnalyticsPanel from "./BestPracticeAnalyticsPanel";
import AuditMonitorPanel from "./AuditMonitorPanel";
import { axiosInstanceToken } from "../../redux/instence";
import { getAllTimes } from "../../Utils/auth";
import {
  isAdminFeaturesUnlocked,
  setAdminFeaturesUnlocked,
  verifyAndUnlockAdminFeatures,
} from "../../Utils/adminUnlock";

const TIMEFRAME_OPTIONS = [
  { key: "7days", label: "Last 7 Days", badge: "7D" },
  { key: "15days", label: "Last 15 Days", badge: "15D" },
  { key: "30days", label: "Last 30 Days", badge: "30D" },
  {
    key: "session",
    label: "Entire Session",
    badge: "Session",
  },
  { key: "1year", label: "Last Year", badge: "1 Year" },
  {
    key: "all",
    label: "All Time (Old Time)",
    badge: "All Time",
  },
];

export default function ExecutiveAnalytics() {
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(
    () => isAdminFeaturesUnlocked(),
  );
  const [pinInput, setPinInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [timeframe, setTimeframe] = useState("session");
  const [activeSection, setActiveSection] =
    useState("overview");
  const [data, setData] = useState(null);

  // Sync unlock state across tabs & components
  useEffect(() => {
    const handleUnlockChange = (e) => {
      setIsAdminUnlocked(Boolean(e.detail?.unlocked));
    };
    window.addEventListener(
      "admin-features-unlock-changed",
      handleUnlockChange,
    );
    return () => {
      window.removeEventListener(
        "admin-features-unlock-changed",
        handleUnlockChange,
      );
    };
  }, []);

  const handleUnlock = async (val) => {
    const clean = (
      val !== undefined ? val : pinInput
    ).trim();
    const res = await verifyAndUnlockAdminFeatures(clean);
    if (res?.success) {
      setIsAdminUnlocked(true);
      setPinInput("");
      message.success(
        "Access granted! Admin Analytics unlocked.",
      );
    } else {
      message.error(
        res?.message || "Incorrect PIN. Access denied.",
      );
    }
  };

  const handleLock = () => {
    setAdminFeaturesUnlocked(false);
    setIsAdminUnlocked(false);
    setPinInput("");
    message.info("Admin Analytics locked and hidden.");
  };

  const fetchAnalytics = async (selectedTf = timeframe) => {
    if (!isAdminUnlocked) return;
    setLoading(true);
    try {
      const res = await axiosInstanceToken.get(
        "/analytics/executive",
        {
          params: { timeframe: selectedTf },
        },
      );
      if (res?.data?.success) {
        setData(res.data);
      }
    } catch (err) {
      console.error(
        "Failed to fetch executive analytics:",
        err,
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdminUnlocked) {
      fetchAnalytics(timeframe);
    }
  }, [isAdminUnlocked, timeframe]);

  const handleTimeframeChange = (newTf) => {
    if (newTf !== timeframe) {
      setTimeframe(newTf);
    }
  };

  const StatCard = ({
    title,
    value,
    subtext,
    icon,
    gradient,
  }) => (
    <Box
      p={6}
      bg="white"
      borderRadius="2xl"
      boxShadow="sm"
      position="relative"
      overflow="hidden"
      borderWidth="1px"
      borderColor="gray.100"
    >
      <Box
        position="absolute"
        top="-20px"
        right="-20px"
        w="100px"
        h="100px"
        bgGradient={gradient}
        opacity={0.1}
        borderRadius="full"
        filter="blur(20px)"
      />
      <Flex justify="space-between" align="center" mb={3}>
        <Text
          fontSize="sm"
          fontWeight="semibold"
          color="gray.500"
        >
          {title}
        </Text>
        <Box
          p={2.5}
          bgGradient={gradient}
          borderRadius="xl"
          color="white"
          shadow="sm"
        >
          {icon}
        </Box>
      </Flex>
      <Heading size="xl" color="gray.800" fontWeight="bold">
        {value}
      </Heading>
      {subtext && (
        <Text fontSize="xs" color="gray.400" mt={1}>
          {subtext}
        </Text>
      )}
    </Box>
  );

  if (!isAdminUnlocked) {
    return (
      <Box
        p={8}
        maxW="560px"
        mx="auto"
        textAlign="center"
        mt={16}
      >
        <Box
          bg="white"
          p={8}
          rounded="2xl"
          shadow="md"
          border="1px solid"
          borderColor="gray.200"
        >
          <Flex direction="column" align="center" gap={5}>
            <Box
              p={4}
              bg="green.50"
              rounded="full"
              color="brand.primary"
            >
              <TrophyOutlined
                style={{
                  fontSize: "40px",
                  color: "#2D4027",
                }}
              />
            </Box>
            <Box>
              <Heading size="md" color="gray.800" mb={1}>
                Institutional Analytics Locked
              </Heading>
              <Text
                fontSize="xs"
                color="gray.500"
                maxW="sm"
                mx="auto"
              >
                Executive Analytics and institutional data
                are restricted for administrative
                monitoring. Enter your 4-digit Security PIN
                to proceed.
              </Text>
            </Box>
            <Box w="full" maxW="280px" position="relative">
              <input
                type="password"
                placeholder="Enter PIN"
                value={pinInput}
                maxLength={6}
                onChange={(e) => {
                  setPinInput(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter")
                    handleUnlock(pinInput);
                }}
                style={{
                  width: "100%",
                  height: "42px",
                  padding: "8px 65px 8px 14px",
                  borderRadius: "12px",
                  border: "1px solid #cbd5e1",
                  outline: "none",
                  fontSize: "14px",
                  backgroundColor: "#ffffff",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                }}
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => handleUnlock(pinInput)}
                style={{
                  position: "absolute",
                  right: "5px",
                  top: "5px",
                  bottom: "5px",
                  padding: "0 14px",
                  backgroundColor: "#2D4027",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                }}
                onMouseOver={(e) =>
                  (e.currentTarget.style.backgroundColor =
                    "#4A6741")
                }
                onMouseOut={(e) =>
                  (e.currentTarget.style.backgroundColor =
                    "#2D4027")
                }
              >
                PIN
              </button>
            </Box>
            <Badge
              colorScheme="green"
              px={3}
              py={1}
              rounded="full"
              fontSize="10px"
            >
              MONITORING STATUS: ACTIVE
            </Badge>
          </Flex>
        </Box>
      </Box>
    );
  }

  return (
    <Box p={{ base: 4, md: 6 }}>
      {/* Header */}
      <Flex
        justify="space-between"
        align="flex-start"
        mb={4}
        wrap="wrap"
        gap={3}
      >
        <Box>
          <Flex align="center" gap={2}>
            <Heading size="lg" color="gray.800">
              Executive Analytics &amp; Institutional
              Insights
            </Heading>
            <Badge
              colorScheme="green"
              fontSize="xs"
              px={2}
              py={0.5}
              borderRadius="md"
            >
              Institutional Monitoring
            </Badge>
          </Flex>
          <Text color="gray.500" fontSize="sm" mt={1}>
            High-level institutional intelligence across all
            evaluation proformas and pedagogical domains.
          </Text>
        </Box>
        <Flex align="center" gap={2}>
          <Button
            onClick={handleLock}
            className="flex items-center gap-1.5"
            style={{
              color: "#ef4444",
              borderColor: "#fca5a5",
            }}
          >
            Lock
          </Button>
          <Button
            onClick={() => fetchAnalytics(timeframe)}
            className="bg-primary text-white flex items-center gap-1.5"
            disabled={loading}
          >
            <ReloadOutlined /> Refresh Data
          </Button>
        </Flex>
      </Flex>

      {/* Timeframe Filter Selection Bar */}
      <Box
        bg="white"
        p={4}
        borderRadius="2xl"
        boxShadow="sm"
        borderWidth="1px"
        borderColor="gray.100"
        mb={6}
      >
        <Flex
          direction={{ base: "column", md: "row" }}
          justify="space-between"
          align={{ base: "stretch", md: "center" }}
          gap={3}
        >
          {/* Label & Active Range Indicator */}
          <Flex align="center" gap={2}>
            <Box
              p={2}
              bg="green.50"
              color="green.700"
              borderRadius="lg"
            >
              <CalendarOutlined
                style={{ fontSize: "18px" }}
              />
            </Box>
            <Box>
              <Flex align="center" gap={2}>
                <Text
                  fontSize="xs"
                  fontWeight="bold"
                  color="gray.700"
                  textTransform="uppercase"
                  letterSpacing="wider"
                >
                  Timeframe Filter
                </Text>
                <Tag
                  colorScheme="green"
                  size="sm"
                  borderRadius="full"
                >
                  {data?.timeframeLabel ||
                    TIMEFRAME_OPTIONS.find(
                      (t) => t.key === timeframe,
                    )?.label}
                </Tag>
              </Flex>
              {data?.dateRange?.start && (
                <Text fontSize="xs" color="gray.400">
                  Range:{" "}
                  {new Date(
                    data.dateRange.start,
                  ).toLocaleDateString([], {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}{" "}
                  –{" "}
                  {new Date(
                    data.dateRange.end || Date.now(),
                  ).toLocaleDateString([], {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </Text>
              )}
            </Box>
          </Flex>

          {/* Desktop/Tablet Pill Button Group */}
          <HStack
            spacing={1.5}
            display={{ base: "none", lg: "flex" }}
            bg="gray.50"
            p={1}
            borderRadius="xl"
            border="1px solid"
            borderColor="gray.200"
          >
            {TIMEFRAME_OPTIONS.map((opt) => {
              const isSelected = timeframe === opt.key;
              return (
                <Box
                  as="button"
                  key={opt.key}
                  type="button"
                  onClick={() =>
                    handleTimeframeChange(opt.key)
                  }
                  px={3}
                  py={1.5}
                  borderRadius="lg"
                  fontSize="xs"
                  fontWeight={
                    isSelected ? "bold" : "medium"
                  }
                  transition="all 0.2s ease"
                  bg={
                    isSelected
                      ? "brand.primary"
                      : "transparent"
                  }
                  color={isSelected ? "white" : "gray.600"}
                  boxShadow={isSelected ? "sm" : "none"}
                  _hover={
                    !isSelected
                      ? {
                          bg: "gray.200",
                          color: "gray.800",
                        }
                      : {}
                  }
                  disabled={loading}
                >
                  {opt.label}
                </Box>
              );
            })}
          </HStack>

          {/* Mobile/Tablet Custom Select */}
          <Box
            display={{ base: "block", lg: "none" }}
            w={{ base: "full", md: "240px" }}
          >
            <Select
              value={timeframe}
              onChange={(val) => handleTimeframeChange(val)}
              disabled={loading}
              options={TIMEFRAME_OPTIONS.map((opt) => ({
                value: opt.key,
                label: opt.label,
              }))}
            />
          </Box>
        </Flex>
      </Box>

      {/* Section View Switcher */}
      <div
        role="tablist"
        aria-label="Analytics Streams"
        className="flex flex-wrap items-center gap-1.5 bg-[#F5F0E8] p-1.5 rounded-2xl border border-stone-200 mb-6"
      >
        {[
          {
            key: "overview",
            label: "All Overview",
            Icon: LayoutDashboard,
          },
          {
            key: "evaluations",
            label: `Evaluations (${data?.totalEvaluations || 0})`,
            Icon: ClipboardCheck,
          },
          {
            key: "lessonPlans",
            label: `Lesson Plans (${data?.lessonPlanAnalytics?.totalUploads || 0})`,
            Icon: BookOpen,
          },
          {
            key: "bestPractices",
            label: `Best Practices (${data?.bestPracticesAnalytics?.repositoryTotal || 0})`,
            Icon: Award,
          },
        ].map(({ key, label, Icon }) => {
          const isActive = activeSection === key;
          return (
            <Button
              key={key}
              type={isActive ? "primary" : "text"}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveSection(key)}
              icon={<Icon className="w-4 h-4" />}
              className={`!rounded-xl !px-4 !py-2 !text-xs !font-semibold ${
                isActive
                  ? "!shadow-xs"
                  : "!text-[#5C5852] hover:!text-[#2D2A26]"
              }`}
            >
              {label}
            </Button>
          );
        })}
      </div>

      {loading ? (
        <Flex justify="center" align="center" h="300px">
          <Spin size="large" />
        </Flex>
      ) : (
        <>
          {activeSection === "overview" && (
            <div className="space-y-6">
              {/* Ecosystem-wide Executive KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() =>
                    setActiveSection("evaluations")
                  }
                  className="text-left bg-white rounded-2xl border border-stone-200 p-5 shadow-xs hover:border-[#4A6741]/60 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#5C5852]">
                      Evaluations Completed
                    </span>
                    <span className="p-2 rounded-xl bg-[#4A6741]/10 text-[#1a4d2e]">
                      <ClipboardCheck className="w-4 h-4" />
                    </span>
                  </div>
                  <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
                    {data?.totalEvaluations || 0}
                  </p>
                  <p className="text-xs text-[#5C5852] mt-1">
                    Avg Score:{" "}
                    {data?.totalEvaluations > 0
                      ? `${data?.overallAverageScore || 0}%`
                      : "—"}{" "}
                    · {data?.totalTeachers || 0} teachers
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActiveSection("lessonPlans")
                  }
                  className="text-left bg-white rounded-2xl border border-stone-200 p-5 shadow-xs hover:border-[#4A6741]/60 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#5C5852]">
                      Lesson Plan Uploads
                    </span>
                    <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                      <Upload className="w-4 h-4" />
                    </span>
                  </div>
                  <p className="text-3xl font-bold text-[#1a4d2e] mt-2 tabular-nums">
                    {data?.lessonPlanAnalytics
                      ?.totalUploads || 0}
                  </p>
                  <p className="text-xs text-[#5C5852] mt-1 tabular-nums">
                    {data?.lessonPlanAnalytics
                      ?.curriculumCoverageRate || 0}
                    % curriculum coverage ·{" "}
                    {data?.lessonPlanAnalytics
                      ?.uniqueUploaders || 0}{" "}
                    uploaders
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActiveSection("bestPractices")
                  }
                  className="text-left bg-white rounded-2xl border border-stone-200 p-5 shadow-xs hover:border-[#4A6741]/60 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#5C5852]">
                      Best Practices Bank
                    </span>
                    <span className="p-2 rounded-xl bg-amber-50 text-amber-700">
                      <Award className="w-4 h-4" />
                    </span>
                  </div>
                  <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
                    {data?.bestPracticesAnalytics
                      ?.repositoryTotal || 0}
                  </p>
                  <p className="text-xs text-[#5C5852] mt-1 tabular-nums">
                    {data?.bestPracticesAnalytics
                      ?.inTimeframeCount || 0}{" "}
                    added in window ·{" "}
                    {data?.bestPracticesAnalytics
                      ?.repositoryStats
                      ?.uniqueContributors || 0}{" "}
                    educators
                  </p>
                </button>

                <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#5C5852]">
                      Monitored Audit Events
                    </span>
                    <span className="p-2 rounded-xl bg-purple-50 text-purple-700">
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                  </div>
                  <p className="text-3xl font-bold text-[#2D2A26] mt-2 tabular-nums">
                    {data?.monitoringSummary
                      ?.totalMonitoredEvents || 0}
                  </p>
                  <p className="text-xs text-[#5C5852] mt-1 tabular-nums">
                    {data?.monitoringSummary
                      ?.lessonPlansEvents || 0}{" "}
                    Lesson Plans ·{" "}
                    {data?.monitoringSummary
                      ?.bestPracticesEvents || 0}{" "}
                    Best Practices
                  </p>
                </div>
              </div>

              {/* Dual Velocity: Evaluations vs Lesson Plan Uploads */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#2D2A26]">
                        Evaluations vs Lesson Plan Upload
                        Velocity
                      </h3>
                      <p className="text-xs text-[#5C5852]">
                        Comparative institutional activity
                        across {data?.timeframeLabel}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-[#1a4d2e]">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#1a4d2e]" />{" "}
                        Evaluations
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-amber-700">
                        <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />{" "}
                        Lesson Plans
                      </span>
                    </div>
                  </div>

                  <div className="flex items-end justify-between h-36 pt-4 px-2 gap-2 overflow-x-auto">
                    {(data?.monthlyTrends || []).map(
                      (item, idx) => {
                        const maxVal = Math.max(
                          ...(
                            data?.monthlyTrends || []
                          ).flatMap((t) => [
                            t.evaluations || 0,
                            t.lessonPlans || 0,
                          ]),
                          4,
                        );
                        const evH = Math.max(
                          6,
                          Math.round(
                            ((item.evaluations || 0) /
                              maxVal) *
                              90,
                          ),
                        );
                        const lpH = Math.max(
                          6,
                          Math.round(
                            ((item.lessonPlans || 0) /
                              maxVal) *
                              90,
                          ),
                        );
                        return (
                          <div
                            key={idx}
                            className="flex flex-col items-center gap-1.5 min-w-[44px]"
                          >
                            <div className="flex items-end gap-1 h-24">
                              <div className="flex flex-col items-center gap-0.5">
                                <span className="text-[10px] font-bold text-[#1a4d2e] tabular-nums">
                                  {item.evaluations || 0}
                                </span>
                                <div
                                  className="w-3.5 rounded-t-md bg-[#1a4d2e] transition-all"
                                  style={{
                                    height: `${evH}px`,
                                  }}
                                />
                              </div>
                              <div className="flex flex-col items-center gap-0.5">
                                <span className="text-[10px] font-bold text-amber-700 tabular-nums">
                                  {item.lessonPlans || 0}
                                </span>
                                <div
                                  className="w-3.5 rounded-t-md bg-amber-500 transition-all"
                                  style={{
                                    height: `${lpH}px`,
                                  }}
                                />
                              </div>
                            </div>
                            <span className="text-[10px] font-medium text-[#5C5852] whitespace-nowrap">
                              {item.month}
                            </span>
                          </div>
                        );
                      },
                    )}
                  </div>
                </div>

                {/* Quick Coverage & Top Stimuli Snapshot */}
                <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 p-5 md:p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#2D2A26]">
                        Lesson Plan Class Coverage Pulse
                      </h3>
                      <p className="text-xs text-[#5C5852]">
                        Top configured classes by completion
                        rate
                      </p>
                    </div>
                    <Button
                      size="small"
                      onClick={() =>
                        setActiveSection("lessonPlans")
                      }
                      className="text-xs"
                    >
                      Details
                    </Button>
                  </div>
                  {(
                    data?.lessonPlanAnalytics
                      ?.classCoverage || []
                  ).length === 0 ? (
                    <p className="text-xs text-[#5C5852] py-6 text-center">
                      No class coverage data available.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {(
                        data?.lessonPlanAnalytics
                          ?.classCoverage || []
                      )
                        .slice(0, 5)
                        .map((cls) => (
                          <div
                            key={cls.classId}
                            className="space-y-1"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#2D2A26]">
                                {cls.className}
                              </span>
                              <span className="font-bold text-[#1a4d2e] tabular-nums">
                                {cls.coveredSlots}/
                                {cls.totalSlots} (
                                {cls.coveragePct}%)
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-stone-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#4A6741]"
                                style={{
                                  width: `${Math.min(100, cls.coveragePct)}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Unified Monitored Stream Feed (Lesson Plans + Best Practices) */}
              <AuditMonitorPanel
                title="Live Monitoring: Lesson Plans & Best Practices Audit Stream"
                subtitle="Consolidated audit trail capturing uploads, edits, views, downloads, prints, and deletions across both modules."
                events={
                  data?.monitoringSummary?.recentFeed || []
                }
                showModuleFilter={true}
                emptyText="No Lesson Plans or Best Practices audit activity recorded in the selected timeframe."
              />
            </div>
          )}

          {activeSection === "evaluations" && (
            <>
              {/* Zero evaluations alert if filter yields 0 */}
              {data?.totalEvaluations === 0 && (
                <Box
                  bg="orange.50"
                  border="1px solid"
                  borderColor="orange.200"
                  p={4}
                  borderRadius="xl"
                  mb={6}
                >
                  <Flex align="center" gap={3}>
                    <Box
                      p={2}
                      bg="orange.100"
                      color="orange.700"
                      borderRadius="md"
                    >
                      <FilterOutlined
                        style={{ fontSize: "16px" }}
                      />
                    </Box>
                    <Box>
                      <Text
                        fontSize="sm"
                        fontWeight="bold"
                        color="orange.800"
                      >
                        No evaluations recorded for{" "}
                        {data?.timeframeLabel ||
                          "this timeframe"}
                      </Text>
                      <Text
                        fontSize="xs"
                        color="orange.600"
                      >
                        Try switching to "Last 30 Days",
                        "Entire Session", or "All Time (Old
                        Time)" to view recorded evaluations.
                      </Text>
                    </Box>
                  </Flex>
                </Box>
              )}

              {/* Key KPI Metrics */}
              <SimpleGrid
                columns={{ base: 1, sm: 2, lg: 4 }}
                spacing={5}
                mb={6}
              >
                <StatCard
                  title="Overall Institutional Score"
                  value={
                    data?.totalEvaluations > 0
                      ? `${data?.overallAverageScore || 0}%`
                      : "—"
                  }
                  subtext={
                    data?.totalEvaluations > 0
                      ? "Cross-form weighted average"
                      : "No evaluations in window"
                  }
                  icon={
                    <TrophyOutlined
                      style={{ fontSize: "20px" }}
                    />
                  }
                  gradient="linear(to-br, #2D4027, #4A6741)"
                />
                <StatCard
                  title="Evaluations Completed"
                  value={data?.totalEvaluations || 0}
                  subtext={`Within ${data?.timeframeLabel || "selected period"}`}
                  icon={
                    <FileDoneOutlined
                      style={{ fontSize: "20px" }}
                    />
                  }
                  gradient="linear(to-br, #1890ff, #096dd9)"
                />
                <StatCard
                  title="Active Teaching Staff"
                  value={data?.totalTeachers || 0}
                  subtext="Registered in roster"
                  icon={
                    <UserOutlined
                      style={{ fontSize: "20px" }}
                    />
                  }
                  gradient="linear(to-br, #722ed1, #531dab)"
                />
                <StatCard
                  title="Evaluation Leaders"
                  value={data?.totalObservers || 0}
                  subtext="Observers &amp; Coordinators"
                  icon={
                    <CheckCircleOutlined
                      style={{ fontSize: "20px" }}
                    />
                  }
                  gradient="linear(to-br, #52c41a, #389e0d)"
                />
              </SimpleGrid>

              {/* Pedagogical Domain Mastery & Grade Distribution */}
              <SimpleGrid
                columns={{ base: 1, lg: 12 }}
                spacing={6}
                mb={8}
              >
                {/* Domain Mastery Breakdown */}
                <Box
                  gridColumn={{ lg: "span 7" }}
                  bg="white"
                  p={6}
                  borderRadius="2xl"
                  boxShadow="sm"
                  borderWidth="1px"
                  borderColor="gray.100"
                >
                  <Flex
                    justify="space-between"
                    align="center"
                    mb={4}
                    wrap="wrap"
                    gap={2}
                  >
                    <Box>
                      <Heading size="md" color="gray.800">
                        Pedagogical Domain Mastery
                      </Heading>
                      <Text fontSize="xs" color="gray.400">
                        Calculated from rubric criteria for{" "}
                        {data?.timeframeLabel}
                      </Text>
                    </Box>
                    <Tag colorScheme="green" size="sm">
                      Standard: 4.0 Rubric
                    </Tag>
                  </Flex>

                  <Box mt={4}>
                    {data?.domainPerformance?.map(
                      (domain, idx) => {
                        const isExceeding =
                          domain.score >= domain.benchmark;
                        return (
                          <Box key={idx} mb={4}>
                            <Flex
                              justify="space-between"
                              align="center"
                              mb={1.5}
                            >
                              <Text
                                fontSize="sm"
                                fontWeight="medium"
                                color="gray.700"
                              >
                                {domain.name}
                              </Text>
                              <Flex align="center" gap={2}>
                                <Text
                                  fontSize="sm"
                                  fontWeight="bold"
                                  color={
                                    isExceeding
                                      ? "green.600"
                                      : "orange.500"
                                  }
                                >
                                  {domain.score}%
                                </Text>
                                <Badge
                                  colorScheme={
                                    isExceeding
                                      ? "green"
                                      : "orange"
                                  }
                                  fontSize="2xs"
                                  borderRadius="full"
                                  px={2}
                                >
                                  {isExceeding
                                    ? "Above Target"
                                    : "Target: " +
                                      domain.benchmark +
                                      "%"}
                                </Badge>
                              </Flex>
                            </Flex>
                            <Progress
                              value={domain.score}
                              size="sm"
                              borderRadius="full"
                              colorScheme={
                                isExceeding
                                  ? "green"
                                  : "orange"
                              }
                              bg="gray.100"
                            />
                          </Box>
                        );
                      },
                    )}
                  </Box>
                </Box>

                {/* Grade Standing & Velocity */}
                <Box
                  gridColumn={{ lg: "span 5" }}
                  bg="white"
                  p={6}
                  borderRadius="2xl"
                  boxShadow="sm"
                  borderWidth="1px"
                  borderColor="gray.100"
                >
                  <Heading
                    size="md"
                    color="gray.800"
                    mb={1}
                  >
                    Grade Standing Distribution
                  </Heading>
                  <Text
                    fontSize="xs"
                    color="gray.400"
                    mb={4}
                  >
                    Evaluation grade tiers for{" "}
                    {data?.timeframeLabel}
                  </Text>

                  <SimpleGrid
                    columns={2}
                    spacing={3}
                    mb={6}
                  >
                    <Box
                      p={3}
                      bg="green.50"
                      borderRadius="xl"
                      border="1px solid"
                      borderColor="green.200"
                    >
                      <Text
                        fontSize="xs"
                        color="green.700"
                        fontWeight="medium"
                      >
                        Tier A+ (≥90%)
                      </Text>
                      <Heading
                        size="lg"
                        color="green.800"
                        mt={1}
                      >
                        {data?.gradeDistribution?.["A+"] ||
                          0}
                      </Heading>
                    </Box>
                    <Box
                      p={3}
                      bg="teal.50"
                      borderRadius="xl"
                      border="1px solid"
                      borderColor="teal.200"
                    >
                      <Text
                        fontSize="xs"
                        color="teal.700"
                        fontWeight="medium"
                      >
                        Tier A (80-89%)
                      </Text>
                      <Heading
                        size="lg"
                        color="teal.800"
                        mt={1}
                      >
                        {data?.gradeDistribution?.["A"] ||
                          0}
                      </Heading>
                    </Box>
                    <Box
                      p={3}
                      bg="blue.50"
                      borderRadius="xl"
                      border="1px solid"
                      borderColor="blue.200"
                    >
                      <Text
                        fontSize="xs"
                        color="blue.700"
                        fontWeight="medium"
                      >
                        Tier B (70-79%)
                      </Text>
                      <Heading
                        size="lg"
                        color="blue.800"
                        mt={1}
                      >
                        {data?.gradeDistribution?.["B"] ||
                          0}
                      </Heading>
                    </Box>
                    <Box
                      p={3}
                      bg="orange.50"
                      borderRadius="xl"
                      border="1px solid"
                      borderColor="orange.200"
                    >
                      <Text
                        fontSize="xs"
                        color="orange.700"
                        fontWeight="medium"
                      >
                        Tier C / D (&lt;70%)
                      </Text>
                      <Heading
                        size="lg"
                        color="orange.800"
                        mt={1}
                      >
                        {(data?.gradeDistribution?.["C"] ||
                          0) +
                          (data?.gradeDistribution?.["D"] ||
                            0)}
                      </Heading>
                    </Box>
                  </SimpleGrid>

                  <Divider mb={4} />

                  <Heading
                    size="sm"
                    color="gray.700"
                    mb={1}
                  >
                    {timeframe === "7days" ||
                    timeframe === "15days"
                      ? `Daily Observation Velocity (${TIMEFRAME_OPTIONS.find((t) => t.key === timeframe)?.label})`
                      : "Observation Velocity Trends"}
                  </Heading>
                  <Text
                    fontSize="2xs"
                    color="gray.400"
                    mb={2}
                  >
                    Number of submitted evaluations over
                    time
                  </Text>

                  <Flex
                    align="flex-end"
                    justify="space-between"
                    h="90px"
                    pt={2}
                    px={1}
                    overflowX="auto"
                  >
                    {data?.monthlyTrends?.map(
                      (item, idx) => {
                        const maxCount = Math.max(
                          ...data.monthlyTrends.map(
                            (t) => t.evaluations,
                          ),
                          4,
                        );
                        const barHeight = Math.max(
                          8,
                          Math.round(
                            (item.evaluations / maxCount) *
                              65,
                          ),
                        );
                        return (
                          <Flex
                            key={idx}
                            direction="column"
                            align="center"
                            gap={1}
                            minW="28px"
                          >
                            <Text
                              fontSize="2xs"
                              fontWeight="bold"
                              color="gray.600"
                            >
                              {item.evaluations}
                            </Text>
                            <Box
                              w={{
                                base: "14px",
                                md: "20px",
                              }}
                              h={`${barHeight}px`}
                              bg="brand.primary"
                              borderRadius="md"
                              transition="all 0.3s"
                              _hover={{
                                bg: "brand.secondary",
                              }}
                            />
                            <Text
                              fontSize="3xs"
                              color="gray.400"
                              textAlign="center"
                              noOfLines={1}
                            >
                              {item.month}
                            </Text>
                          </Flex>
                        );
                      },
                    )}
                  </Flex>
                </Box>
              </SimpleGrid>

              {/* Recent Evaluations Table */}
              <Box
                bg="white"
                p={6}
                borderRadius="2xl"
                boxShadow="sm"
                borderWidth="1px"
                borderColor="gray.100"
              >
                <Flex
                  justify="space-between"
                  align="center"
                  mb={4}
                  wrap="wrap"
                  gap={2}
                >
                  <Box>
                    <Heading size="md" color="gray.800">
                      Evaluations in Selected Timeframe
                    </Heading>
                    <Text fontSize="xs" color="gray.400">
                      {data?.recentHighlights?.length || 0}{" "}
                      observations found within{" "}
                      {data?.timeframeLabel}
                    </Text>
                  </Box>
                </Flex>

                <Table
                  dataSource={data?.recentHighlights || []}
                  rowKey="id"
                  pagination={false}
                  locale={{
                    emptyText: (
                      <Box
                        py={8}
                        textAlign="center"
                        color="gray.400"
                      >
                        <Text fontSize="sm">
                          No observations recorded in{" "}
                          {data?.timeframeLabel}
                        </Text>
                        <Text
                          fontSize="xs"
                          color="gray.400"
                          mt={1}
                        >
                          Try selecting "Entire Session" or
                          "All Time (Old Time)" above.
                        </Text>
                      </Box>
                    ),
                  }}
                  columns={[
                    {
                      title: "Teacher",
                      dataIndex: "teacherName",
                      key: "teacherName",
                      render: (text) => (
                        <Text
                          fontWeight="semibold"
                          color="gray.800"
                        >
                          {text}
                        </Text>
                      ),
                    },
                    {
                      title: "Observer",
                      dataIndex: "observerName",
                      key: "observerName",
                    },
                    {
                      title: "Subject",
                      dataIndex: "subject",
                      key: "subject",
                    },
                    {
                      title: "Evaluation Type",
                      dataIndex: "formType",
                      key: "formType",
                      render: (val) => (
                        <Tag
                          colorScheme={
                            val === "Co-Scholastic"
                              ? "purple"
                              : "green"
                          }
                          size="sm"
                        >
                          {val}
                        </Tag>
                      ),
                    },
                    {
                      title: "Score",
                      dataIndex: "percentage",
                      key: "percentage",
                      render: (val, record) => (
                        <Flex align="center" gap={2}>
                          <Badge
                            colorScheme={
                              val >= 80
                                ? "green"
                                : val >= 65
                                  ? "blue"
                                  : "orange"
                            }
                            fontSize="xs"
                            px={2}
                            py={0.5}
                            borderRadius="md"
                          >
                            {val}% ({record.grade})
                          </Badge>
                        </Flex>
                      ),
                    },
                    {
                      title: "Date",
                      dataIndex: "date",
                      key: "date",
                      render: (val) => (
                        <Text
                          fontSize="xs"
                          color="gray.500"
                        >
                          {getAllTimes(val).formattedDate}
                        </Text>
                      ),
                    },
                  ]}
                />
              </Box>
            </>
          )}

          {activeSection === "lessonPlans" && (
            <LessonPlanAnalyticsPanel
              analytics={data?.lessonPlanAnalytics}
              timeframeLabel={data?.timeframeLabel}
            />
          )}

          {activeSection === "bestPractices" && (
            <BestPracticeAnalyticsPanel
              analytics={data?.bestPracticesAnalytics}
              timeframeLabel={data?.timeframeLabel}
            />
          )}
        </>
      )}
    </Box>
  );
}

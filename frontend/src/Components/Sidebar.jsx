import React, { useMemo, useState, useEffect } from "react";
import { Menu } from "./Data";
import { getUserId } from "../Utils/auth";
import { isCuteMalkinThemeActive } from "../Utils/cuteMalkinTheme";
import { isAdminFeaturesUnlocked } from "../Utils/adminUnlock";
import { isDevOrLocalEnv } from "../Utils/env";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  FileText,
  Users,
  User,
  Layers,
  ClipboardList,
  CheckSquare,
  BookOpen,
  TrendingUp,
  ShieldCheck,
  LogOut,
  ChevronRight,
  ChevronDown,
  CalendarDays,
  GraduationCap,
  Scale,
  PieChart,
  BarChart3,
  Sparkles,
  History,
  BookOpenCheck,
  Lock,
} from "lucide-react";
import {
  Box,
  VStack,
  Text,
  Flex,
  Icon,
  Button,
  Heading,
  Divider,
  Avatar,
  Select,
  Spinner,
  Tooltip,
} from "@chakra-ui/react";
import { useSessionPicker, SESSIONS } from "../hooks/useSessionPicker";
import { usePermissions } from "../context/PermissionsContext";

const iconMap = {
  Dashboard: LayoutDashboard,
  Reports: FileText,
  User: Users,
  Profile: User,
  "Class / Section": Layers,
  "Fortnightly Monitor": ClipboardList,
  "Classroom Walkthrough": CheckSquare,
  "Notebook Checking": BookOpen,
  "Learning Progress Checklist": TrendingUp,
  "Wing Coordinator": ShieldCheck,
  "Co-Scholastic Classroom Observation": GraduationCap,
  "Co-Scholastic Observation": GraduationCap,
  "Accountability Mechanism": Scale,
  Overview: PieChart,
  Overviews: PieChart,
  "Admin Analytics": BarChart3,
  "Analytics & Insights": BarChart3,
  "Analytics & Insights (Dev)": BarChart3,
  "Audit Logs": History,
  "Permissions & Access": Lock,
  "Growth Portfolio (Dev)": Sparkles,
  "Best Practices": BookOpenCheck,
  "Best Practices for Teachers": BookOpenCheck,
  "Lesson Plans": FileText,
};

function Sidebar({ collapsed, onCloseDrawer }) {
  const location = useLocation();
  const PATHROUTE = location.pathname;
  const userData = getUserId();
  const Role = userData?.access || "default";
  const userName = userData?.name || "User";

  const isDev = isDevOrLocalEnv();
  const isAdmin = Role === "Superadmin";
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(() => isAdminFeaturesUnlocked());
  const { hasTabAccess } = usePermissions();
  const [expandedGroups, setExpandedGroups] = useState(() => ({
    "/lesson-plans": true,
  }));

  const toggleGroup = (route) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [route]: prev[route] === false ? true : !prev[route],
    }));
  };

  useEffect(() => {
    const handleAdminUnlock = (e) => {
      setIsAdminUnlocked(Boolean(e.detail?.unlocked));
    };
    window.addEventListener("admin-features-unlock-changed", handleAdminUnlock);
    return () => {
      window.removeEventListener("admin-features-unlock-changed", handleAdminUnlock);
    };
  }, []);

  const menuItems = useMemo(() => {
    const rawItems = Menu[Role] || [];
    let filtered = rawItems;

    if (isAdmin) {
      // If not unlocked with PIN 1111: strictly hide Audit Logs, Admin Analytics, and Permissions & Access
      if (!isAdminUnlocked) {
        filtered = filtered.filter(
          (item) =>
            item.route !== "/audit-logs" &&
            item.route !== "/analytics-insights" &&
            item.route !== "/permissions" &&
            !item.label?.toLowerCase().includes("audit") &&
            !item.label?.toLowerCase().includes("intelligence") &&
            !item.name?.toLowerCase().includes("audit") &&
            !item.name?.toLowerCase().includes("analytics") &&
            !item.name?.toLowerCase().includes("permissions")
        );
      }
    } else if (Role === "Observer") {
      if (!isDev) {
        filtered = filtered.filter(
          (item) =>
            item.route !== "/analytics-insights" &&
            !item.label?.toLowerCase().includes("(dev)") &&
            !item.name?.toLowerCase().includes("(dev)")
        );
      }
    } else if (Role === "Teacher") {
      if (!isDev) {
        filtered = filtered.filter(
          (item) =>
            item.route !== "/my-portfolio" &&
            !item.label?.toLowerCase().includes("(dev)") &&
            !item.name?.toLowerCase().includes("(dev)")
        );
      }
    }

    // Apply dynamic permission-based access control (if tab is disabled for user/role, hide it)
    if (typeof hasTabAccess === "function") {
      filtered = filtered.filter((item) => {
        if (!item.route) return true; // section labels are checked below
        if (Array.isArray(item.children) && item.children.length > 0) {
          return hasTabAccess(item.route);
        }
        return item.alwaysLive ? true : hasTabAccess(item.route);
      });
    }

    // Clean up empty section headers (if no items follow a label, prune it)
    const cleaned = [];
    for (let i = 0; i < filtered.length; i++) {
      const curr = filtered[i];
      if (curr.label) {
        const hasNextItems = filtered.slice(i + 1).some((next) => !next.label);
        if (hasNextItems) {
          cleaned.push(curr);
        }
      } else {
        cleaned.push(curr);
      }
    }

    return cleaned;
  }, [Role, isDev, isAdmin, isAdminUnlocked, hasTabAccess]);
  const { session, changeSession, loading } = useSessionPicker();
  const [isCute, setIsCute] = useState(() => isCuteMalkinThemeActive());

  useEffect(() => {
    const handleThemeChange = (e) => {
      setIsCute(Boolean(e.detail?.active));
    };
    window.addEventListener("cute-theme-changed", handleThemeChange);
    return () => {
      window.removeEventListener("cute-theme-changed", handleThemeChange);
    };
  }, []);

  const handleLogout = () => {
    localStorage.clear();
    window.location.replace("/");
  };

  return (
    <Flex
      direction="column"
      h="100vh"
      py={8}
      px={collapsed ? 2 : 5}
      bg="white"
      borderRight="1px"
      borderColor="gray.100"
      justify="space-between"
      transition="all 0.3s ease"
      overflowY="auto"
      overflowX="hidden"
    >
      <Box>
        {/* ── Logo ────────────────────────────────────────────── */}
        <Flex
          mb={6}
          align="center"
          justify={collapsed ? "center" : "flex-start"}
          px={collapsed ? 0 : 2}
          gap={3}
        >
          <Box
            flexShrink={0}
            p={2}
            bg={isCute ? "pink.400" : "brand.primary"}
            borderRadius="lg"
            display="flex"
            alignItems="center"
            justifyContent="center"
            boxShadow={isCute ? "0 4px 12px rgba(244, 114, 182, 0.4)" : undefined}
          >
            {isCute ? <Sparkles size={18} color="white" /> : <Layers size={18} color="white" />}
          </Box>
          {!collapsed && (
            <Box>
              <Heading
                size="md"
                color={isCute ? "pink.800" : "gray.800"}
                letterSpacing="tight"
                fontWeight="800"
                fontSize={isCute ? "md" : "lg"}
                lineHeight="1"
              >
                {isCute ? "SoftGirl CEO" : "SchoolPortal"}
              </Heading>
              {isCute && (
                <Text
                  fontSize="9px"
                  fontWeight="bold"
                  color="pink.400"
                  letterSpacing="wider"
                  textTransform="uppercase"
                  mt={1}
                >
                  Soft Life Suite
                </Text>
              )}
            </Box>
          )}
        </Flex>

        {/* ── Session Picker ───────────────────────────────────── */}
        {collapsed ? (
          // Compact badge when sidebar is collapsed
          <Tooltip label={`Session: ${session}`} placement="right" hasArrow>
            <Flex
              direction="column"
              align="center"
              mb={5}
              gap={1}
              cursor="default"
            >
              <Box
                p={1.5}
                borderRadius="lg"
                bg="brand.background"
                display="flex"
                alignItems="center"
                justifyContent="center"
              >
                <CalendarDays size={15} color="#4A6741" />
              </Box>
              <Text
                fontSize="9px"
                fontWeight="700"
                color="brand.primary"
                letterSpacing="-0.02em"
                lineHeight="1"
              >
                {session.slice(0, 4)}
              </Text>
            </Flex>
          </Tooltip>
        ) : (
          // Full session dropdown in expanded mode
          <Box
            mb={6}
            px={2}
            py={3}
            bg="brand.background"
            borderRadius="xl"
            border="1px solid"
            borderColor="brand.mid"
            opacity={0.95}
          >
            <Flex align="center" gap={2} mb={2} px={1}>
              <CalendarDays size={13} color="#4A6741" />
              <Text
                fontSize="10px"
                fontWeight="700"
                color="brand.primary"
                textTransform="uppercase"
                letterSpacing="1px"
              >
                Academic Session
              </Text>
              {loading && <Spinner size="xs" color="brand.primary" ml="auto" />}
            </Flex>
            <Select
              size="sm"
              value={session}
              onChange={(e) => changeSession(e.target.value)}
              borderRadius="lg"
              border="1px solid"
              borderColor="brand.mid"
              bg="white"
              color="brand.text"
              fontWeight="600"
              fontSize="13px"
              _focus={{
                borderColor: "brand.primary",
                boxShadow: "0 0 0 1px #4A6741",
              }}
              _hover={{ borderColor: "brand.primary" }}
              cursor="pointer"
              iconColor="brand.primary"
            >
              {SESSIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </Box>
        )}

        {/* ── Navigation Items ────────────────────────────────── */}
        <VStack spacing={0.5} align="stretch">
          {menuItems.map((item, index) => {
            /* Section label */
            if (item.label) {
              return (
                !collapsed && (
                  <Text
                    key={`label-${index}`}
                    fontSize="10px"
                    fontWeight="700"
                    color="gray.400"
                    textTransform="uppercase"
                    letterSpacing="1.5px"
                    mt={6}
                    mb={1}
                    px={3}
                  >
                    {item.label}
                  </Text>
                )
              );
            }

            const hasChildren =
              !collapsed &&
              Array.isArray(item.children) &&
              item.children.length > 0;
            const isActive =
              PATHROUTE === item.route ||
              (item.route !== "/" &&
                item.route !== "/dashboard" &&
                PATHROUTE.startsWith(item.route));
            const LucideIcon = iconMap[item.name] || FileText;

            if (hasChildren) {
              const isExpanded = expandedGroups[item.route] ?? isActive;
              return (
                <Box key={`group-${index}`}>
                  <Flex
                    align="center"
                    gap={3}
                    py="10px"
                    px={3}
                    borderRadius="xl"
                    bg={isActive ? "brand.primary" : "transparent"}
                    color={isActive ? "white" : "gray.600"}
                    fontWeight={isActive ? "semibold" : "medium"}
                    transition="all 0.18s ease"
                    cursor="pointer"
                    onClick={() => toggleGroup(item.route)}
                    _hover={{
                      bg: isActive ? "brand.primary" : "gray.50",
                      color: isActive ? "white" : "brand.primary",
                    }}
                  >
                    <Icon
                      as={LucideIcon}
                      boxSize="18px"
                      flexShrink={0}
                      strokeWidth={isActive ? 2.5 : 2}
                    />
                    <Text
                      flex="1"
                      fontSize="13.5px"
                      fontWeight="inherit"
                      color="inherit"
                      lineHeight="1"
                      letterSpacing="-0.01em"
                      whiteSpace="nowrap"
                      overflow="hidden"
                      textOverflow="ellipsis"
                    >
                      {item.name}
                    </Text>
                    {isExpanded ? (
                      <ChevronDown size={14} style={{ opacity: 0.75, flexShrink: 0 }} />
                    ) : (
                      <ChevronRight size={14} style={{ opacity: 0.75, flexShrink: 0 }} />
                    )}
                  </Flex>
                  {isExpanded && (
                    <VStack
                      spacing={0.5}
                      align="stretch"
                      pl={5}
                      mt={1}
                      mb={1}
                      borderLeft="1px solid"
                      borderColor="gray.200"
                      ml={4}
                    >
                      {item.children.map((sub, subIdx) => {
                        const isSubActive = sub.exact
                          ? PATHROUTE === sub.route || PATHROUTE === `${sub.route}/upload`
                          : PATHROUTE === sub.route || PATHROUTE.startsWith(`${sub.route}/`);
                        return (
                          <Flex
                            as={Link}
                            to={sub.route}
                            onClick={onCloseDrawer}
                            key={`sublink-${index}-${subIdx}`}
                            align="center"
                            gap={2}
                            py="8px"
                            px={3}
                            borderRadius="lg"
                            bg={isSubActive ? "#E9F2E8" : "transparent"}
                            color={isSubActive ? "#1a4d2e" : "gray.600"}
                            fontWeight={isSubActive ? "semibold" : "medium"}
                            fontSize="12.5px"
                            transition="all 0.15s ease"
                            _hover={{
                              bg: isSubActive ? "#E9F2E8" : "gray.50",
                              color: "#1a4d2e",
                              textDecoration: "none",
                            }}
                            textDecoration="none"
                          >
                            <Box
                              w="6px"
                              h="6px"
                              borderRadius="full"
                              bg={isSubActive ? "#1a4d2e" : "gray.300"}
                              flexShrink={0}
                            />
                            <Text flex="1" lineHeight="1.2" whiteSpace="nowrap">
                              {sub.name}
                            </Text>
                          </Flex>
                        );
                      })}
                    </VStack>
                  )}
                </Box>
              );
            }

            return (
              <Flex
                as={Link}
                to={item.route}
                onClick={onCloseDrawer}
                key={`link-${index}`}
                alignContent="center"                       /* single axis — guaranteed alignment */
                gap={3}
                justifyContent={'center'}
                py="10px"
                px={collapsed ? 0 : 3}
                borderRadius="xl"
                bg={isActive ? "brand.primary" : "transparent"}
                color={isActive ? "white" : "gray.500"}
                fontWeight={isActive ? "semibold" : "medium"}
                transition="all 0.18s ease"
                justify={collapsed ? "center" : "flex-start"}
                _hover={{
                  bg: isActive ? "brand.primary" : "gray.50",
                  color: isActive ? "white" : "brand.primary",
                  textDecoration: "none",
                }}
                textDecoration="none"
                role="group"
              >
                {/* Icon — fixed size, never stretches */}
                <Icon
                  as={LucideIcon}
                  boxSize="18px"           /* use boxSize, not fontSize */
                  flexShrink={0}
                  strokeWidth={isActive ? 2.5 : 2}
                />

                {/* Label + active chevron */}
                {!collapsed && (
                  <>
                    <Text
                      flex="1"
                      fontSize="13.5px"
                      fontWeight="inherit"
                      color="inherit"
                      lineHeight="1"        /* remove extra line-height gap */
                      letterSpacing="-0.01em"
                      whiteSpace="nowrap"
                      overflow="hidden"
                      textOverflow="ellipsis"
                    >
                      {item.name}
                    </Text>
                    {isActive && (
                      <ChevronRight
                        size={13}
                        style={{ opacity: 0.6, flexShrink: 0 }}
                      />
                    )}
                  </>
                )}
              </Flex>
            );
          })}
        </VStack>
      </Box>

      {/* ── User Actions ─────────────────────────────────────── */}
      <Box px={collapsed ? 0 : 1} pb={2}>
        <Divider mb={4} borderColor="gray.100" />

        {!collapsed ? (
          <VStack spacing={3} align="stretch">
            <Button
              leftIcon={<LogOut size={15} />}
              variant="ghost"
              w="100%"
              justifyContent="flex-start"
              colorScheme="red"
              color="gray.500"
              _hover={{ bg: "red.50", color: "red.600" }}
              onClick={handleLogout}
              borderRadius="xl"
              fontSize="13.5px"
              fontWeight="600"
              h="42px"
              px={3}
              gap={3}
            >
              Log out
            </Button>
          </VStack>
        ) : (
          <VStack spacing={4} align="center">
            <Avatar
              size="sm"
              name={userName}
              bg="brand.primary"
              cursor="pointer"
              onClick={() => (window.location.href = "/profile")}
            />
            <Button
              variant="ghost"
              size="sm"
              colorScheme="red"
              color="gray.500"
              onClick={handleLogout}
              p={0}
              minW={0}
            >
              <LogOut size={18} />
            </Button>
          </VStack>
        )}
      </Box>
    </Flex>
  );
}

export default Sidebar;

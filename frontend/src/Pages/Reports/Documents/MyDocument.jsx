import React from "react";
import {
  Page,
  Text,
  View,
  Document,
  StyleSheet,
  Image,
} from "@react-pdf/renderer";
import { resolvePdfSchoolHeader } from "./pdfHeaderHelper";
import { getAllTimes } from "../../../Utils/auth";
import {
  questions,
  questionsOld,
  cutoffDate,
} from "../../../Components/normalData";
import { calculateScorenew } from "../../../Utils/calculateScore";
import { PDF_FONT } from "../pdfFonts"; // registers NotoSansDevanagari (Hindi + Latin)

const styles = StyleSheet.create({
  page: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderWidth: 1,
    justifyContent: "flex-start",
  },
  container: {
    borderWidth: 1,
    margin: 20,
    padding: 20,
    paddingTop: 0,
    width: "100%",
  },
  newBox: {
    display: "flex",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
    marginTop: 8,
    paddingHorizontal: 6,
  },
  newBoxText: {
    fontFamily: PDF_FONT,
    fontSize: 10,
    fontWeight: "bold",
    color: "#2D2A26",
  },
  headerSection: {
    flexDirection: "row",
    width: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  logo: { width: 100, height: 120 },
  logoBanner: { width: 300, height: 80 },
  title: {
    justifyContent: "center",
    flexDirection: "row",
    marginBottom: 5,
    fontFamily: PDF_FONT,
    fontSize: 12,
  },
  table: {
    width: "100%",
    borderWidth: 1,
    borderRightWidth: 0,
  },
  row: {
    flexDirection: "row",
    borderBottomWidth: 1,
  },
  colQuestion: { width: "60%", borderRightWidth: 1, padding: 5 },
  colTeacher: { width: "20%", borderRightWidth: 1, padding: 5 },
  colObserver: { width: "20%", borderRightWidth: 1, padding: 5 },
  headerText: {
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 11,
    textAlign: "center",
  },
  cellText: {
    fontFamily: PDF_FONT,
    fontSize: 11,
    textAlign: "center",
  },
  cellTextLeft: {
    fontFamily: PDF_FONT,
    fontSize: 11,
  },
  pageNumber: {
    fontFamily: PDF_FONT,
    fontSize: 10,
    textAlign: "right",
    marginTop: 5,
    color: "#666",
  },
});

// ── Score helpers ─────────────────────────────────────

// ── Reusable row ──────────────────────────────────────
const TableRow = ({
  label,
  teacherVal,
  observerVal,
  isLast = false,
  bgColor = "transparent",
}) => (
  <View
    style={[
      styles.row,
      { backgroundColor: bgColor },
      isLast && { borderBottomWidth: 0 },
    ]}
  >
    <View style={styles.colQuestion}>
      <Text style={styles.cellTextLeft}>{label}</Text>
    </View>
    <View style={styles.colTeacher}>
      <Text style={styles.cellText}>{teacherVal ?? "-"}</Text>
    </View>
    <View style={styles.colObserver}>
      <Text style={styles.cellText}>{observerVal ?? "-"}</Text>
    </View>
  </View>
);

// ── Reusable page header ──────────────────────────────
const PageHeader = ({ title, pageNum, totalPages }) => {
  const { showCrest, logoSrc, bannerSrc } = resolvePdfSchoolHeader();
  return (
    <>
      <View style={styles.headerSection}>
        {showCrest && logoSrc ? <Image src={logoSrc} style={styles.logo} /> : null}
        {bannerSrc ? <Image src={bannerSrc} style={styles.logoBanner} /> : null}
      </View>
      <View style={styles.title}>
        <Text>{title}</Text>
      </View>
      <Text style={styles.pageNumber}>
        Page {pageNum} of {totalPages}
      </Text>
    </>
  );
};

// ── Column header row ─────────────────────────────────
const ColumnHeaders = () => (
  <View style={styles.row}>
    <View style={styles.colQuestion}>
      <Text style={styles.headerText}>Questions</Text>
    </View>
    <View style={styles.colTeacher}>
      <Text style={styles.headerText}>Teacher</Text>
    </View>
    <View style={styles.colObserver}>
      <Text style={styles.headerText}>Observer</Text>
    </View>
  </View>
);

const QUESTIONS_PER_PAGE = 18;

// ── Main document ─────────────────────────────────────
const MyDocument = ({ data }) => {
  const activeQuestions =
    new Date(data?.createdAt) < new Date(cutoffDate) ? questionsOld : questions;

  const teacher = data?.teacherForm;
  const observer = data?.observerForm;

  const teacherScores = calculateScorenew(teacher, activeQuestions);
  const observerScores = calculateScorenew(observer, activeQuestions);

  const className =
    typeof data?.className === "object" ? data.className.name : data?.className;
  const classSection = `${className ?? ""}/${data?.section ?? ""}`;
  const formattedDate = data?.date ? (getAllTimes(data.date)?.formattedDate2 ?? "-") : "-";

  const isTeacherCreator = !data?.teacherID && data?.isTeacher;
  const teacherName =
    data?.teacherID?.name ||
    (isTeacherCreator ? data?.userId?.name : "") ||
    data?.teacherName ||
    "-";
  const observerName =
    data?.coordinatorID?.name ||
    (!isTeacherCreator ? data?.userId?.name : "") ||
    "-";
  // Split questions into chunks of 20
  const page1Questions = activeQuestions.slice(0, QUESTIONS_PER_PAGE);
  const page2Questions = activeQuestions.slice(QUESTIONS_PER_PAGE);
  const totalPages = page2Questions.length > 0 ? 2 : 1;

  return (
    <Document>
      {/* ── PAGE 1 ── */}
      <Page size="A4" style={styles.page}>
        <View style={styles.container}>
          <PageHeader
            title="Fortnightly Monitor"
            pageNum={1}
            totalPages={totalPages}
          />
          <View style={styles.newBox}>
            <Text style={styles.newBoxText}>Teacher Name: {teacherName}</Text>
            <Text style={styles.newBoxText}>Observer Name: {observerName}</Text>
          </View>
          <View style={styles.table}>
            <ColumnHeaders />

            {/* Class & Section + Date only on page 1 */}
            <TableRow
              label="Class & Section"
              teacherVal={classSection}
              observerVal={classSection}
              bgColor="rgba(172, 172, 172, 1)"
            />
            <TableRow
              label="Date"
              teacherVal={formattedDate}
              observerVal={formattedDate}
              bgColor="rgba(172, 172, 172, 1)"
            />

            {/* First 20 questions */}
            {page1Questions.map((item, index) => (
              <TableRow
                key={index}
                label={item.name}
                teacherVal={teacher?.[item.key] || "-"}
                observerVal={observer?.[item.key] || "-"}
                // If no page 2, show scores at end of page 1
                isLast={totalPages === 1 && index === page1Questions.length - 1}
              />
            ))}

            {/* If only 1 page, show scores here */}
            {totalPages === 1 && (
              <>
                <TableRow
                  label="Total Score"
                  teacherVal={String(teacherScores.score)}
                  observerVal={String(observerScores.score)}
                  bgColor="#f0f0f0"
                />
                <TableRow
                  label="Out of"
                  teacherVal={String(teacherScores.total)}
                  observerVal={String(observerScores.total)}
                  isLast
                  bgColor="#f0f0f0"
                />
              </>
            )}
          </View>
        </View>
      </Page>

      {/* ── PAGE 2 (only if there are remaining questions) ── */}
      {page2Questions.length > 0 && (
        <Page size="A4" style={styles.page}>
          <View style={styles.container}>
            <PageHeader
              title="Fortnightly Monitor (Continued)"
              pageNum={2}
              totalPages={totalPages}
            />
            <View style={styles.table}>
              <ColumnHeaders />

              {/* Remaining questions */}
              {page2Questions.map((item, index) => (
                <TableRow
                  key={index}
                  label={item.name}
                  teacherVal={teacher?.[item.key] || "-"}
                  observerVal={observer?.[item.key] || "-"}
                />
              ))}

              {/* Total Score & Out of always at end of last page */}
              <TableRow
                label="Total Score"
                teacherVal={String(teacherScores.score)}
                observerVal={String(observerScores.score)}
                bgColor="#f0f0f0"
              />
              <TableRow
                label="Out of"
                teacherVal={String(teacherScores.total)}
                observerVal={String(observerScores.total)}
                isLast
                bgColor="#f0f0f0"
              />
            </View>
          </View>
        </Page>
      )}
    </Document>
  );
};

export default MyDocument;

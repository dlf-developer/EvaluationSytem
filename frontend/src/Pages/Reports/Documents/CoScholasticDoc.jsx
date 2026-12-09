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
import { PDF_FONT } from "../pdfFonts";

const safeText = (val, fallback = "—") => {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "object") {
    return val.name || val.className || val.label || val.title || fallback;
  }
  return String(val);
};

const C = {
  primary: "#1a4d2e",
  primaryLight: "#e8f5e9",
  gray: "#6b7280",
  lightGray: "#f9fafb",
  border: "#d1d5db",
  white: "#ffffff",
  text: "#1f2937",
  success: "#15803d",
  warning: "#b45309",
};

const s = StyleSheet.create({
  page: { backgroundColor: C.white, fontFamily: PDF_FONT, fontSize: 8.5, padding: 20 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  logo: { width: 44, height: 50 },
  logoBanner: { width: 140, height: 35 },
  reportTitle: { fontSize: 13, fontWeight: "bold", color: C.primary, textAlign: "center", marginVertical: 3 },
  subTitle: { fontSize: 8, color: C.gray, textAlign: "center", marginBottom: 6 },

  metaGrid: { flexDirection: "row", flexWrap: "wrap", marginBottom: 10, padding: 6, backgroundColor: C.lightGray, borderRadius: 4, borderWidth: 1, borderColor: C.border },
  metaItem: { width: "33.33%", paddingVertical: 2.5, paddingHorizontal: 4 },
  metaLabel: { fontSize: 6.5, color: C.gray, textTransform: "uppercase", fontWeight: "bold", marginBottom: 1 },
  metaValue: { fontSize: 8, fontWeight: "bold", color: C.text },

  sectionHead: {
    backgroundColor: C.primary,
    color: C.white,
    paddingVertical: 3.5,
    paddingHorizontal: 6,
    fontSize: 9,
    fontWeight: "bold",
    marginTop: 8,
    marginBottom: 4,
    borderRadius: 2,
  },
  sectionSubHead: {
    backgroundColor: C.primaryLight,
    color: C.primary,
    paddingVertical: 3,
    paddingHorizontal: 6,
    fontSize: 8,
    fontWeight: "bold",
    marginTop: 6,
    marginBottom: 3,
  },

  table: { borderWidth: 1, borderColor: C.border, marginBottom: 6, borderRadius: 2 },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: C.border, minHeight: 18, alignItems: "center" },
  tableRowLast: { flexDirection: "row", minHeight: 18, alignItems: "center" },
  thQuestion: { width: "85%", backgroundColor: C.lightGray, padding: 4, fontSize: 7.5, fontWeight: "bold", color: C.text, borderRightWidth: 1, borderRightColor: C.border },
  thScore: { width: "15%", backgroundColor: C.lightGray, padding: 4, fontSize: 7.5, fontWeight: "bold", color: C.text, textAlign: "center" },
  tdQuestion: { width: "85%", padding: 4, fontSize: 7.5, color: C.text, borderRightWidth: 1, borderRightColor: C.border },
  tdScore: { width: "15%", padding: 4, fontSize: 7.5, fontWeight: "bold", color: C.primary, textAlign: "center" },

  qBox: { marginBottom: 6, padding: 6, backgroundColor: C.lightGray, borderRadius: 3, borderWidth: 1, borderColor: C.border },
  qLabel: { fontSize: 7.5, color: C.primary, fontWeight: "bold", marginBottom: 2 },
  qValue: { fontSize: 7.5, color: C.text, lineHeight: 1.3 },

  footer: {
    position: "absolute",
    bottom: 12,
    left: 20,
    right: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: 4,
  },
  footerText: { fontSize: 6.5, color: C.gray },
});

const CoScholasticDoc = ({ data }) => {
  const { showCrest, logoSrc, bannerSrc, schoolTitle } = resolvePdfSchoolHeader();
  const g = data?.grenralDetails || {};
  const teacherName = safeText(g.NameoftheVisitingTeacher);
  const observerName = safeText(data?.createdBy);
  const obsDate = g.DateOfObservation
    ? getAllTimes(g.DateOfObservation)?.formattedDate2 || "—"
    : "—";

  const renderRubricSection = (title, items = []) => {
    if (!Array.isArray(items) || items.length === 0) return null;
    return (
      <View wrap={false} style={{ marginBottom: 4 }}>
        <Text style={s.sectionSubHead}>{title}</Text>
        <View style={s.table}>
          <View style={s.tableRow}>
            <Text style={s.thQuestion}>Parameter / Criterion</Text>
            <Text style={s.thScore}>Rating</Text>
          </View>
          {items.map((it, idx) => {
            const isLast = idx === items.length - 1;
            return (
              <View key={idx} style={isLast ? s.tableRowLast : s.tableRow}>
                <Text style={s.tdQuestion}>{safeText(it?.question, `Parameter ${idx + 1}`)}</Text>
                <Text style={s.tdScore}>{safeText(it?.answer)}</Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <Document title={`Co-Scholastic-Report-${data?._id || "view"}`} author={`${schoolTitle} Evaluation System`}>
      <Page size="A4" style={s.page}>
        {/* Header */}
        <View style={s.header}>
          {showCrest && logoSrc ? <Image src={logoSrc} style={s.logo} /> : null}
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={s.reportTitle}>CO-SCHOLASTIC CLASSROOM OBSERVATION</Text>
            <Text style={s.subTitle}>Comprehensive Teacher Evaluation &amp; Reflection Report</Text>
          </View>
          {bannerSrc ? <Image src={bannerSrc} style={s.logoBanner} /> : null}
        </View>

        {/* Metadata Grid */}
        <View style={s.metaGrid}>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Visiting Teacher</Text>
            <Text style={s.metaValue}>{teacherName}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Observer</Text>
            <Text style={s.metaValue}>{observerName}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Date of Observation</Text>
            <Text style={s.metaValue}>{obsDate}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Class &amp; Section</Text>
            <Text style={s.metaValue}>{safeText(g.className)} - {safeText(g.Section)}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Subject / Activity</Text>
            <Text style={s.metaValue}>{safeText(g.Subject)}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Topic / Lesson</Text>
            <Text style={s.metaValue}>{safeText(g.Topic)}</Text>
          </View>
          {data?.totalScores !== undefined && (
            <View style={s.metaItem}>
              <Text style={s.metaLabel}>Total Score</Text>
              <Text style={s.metaValue}>{data.totalScores} / {data.scoreOutof || 40}</Text>
            </View>
          )}
          {data?.percentageScore !== undefined && (
            <View style={s.metaItem}>
              <Text style={s.metaLabel}>Percentage</Text>
              <Text style={s.metaValue}>{data.percentageScore}%</Text>
            </View>
          )}
          {data?.Grade && (
            <View style={s.metaItem}>
              <Text style={s.metaLabel}>Grade</Text>
              <Text style={s.metaValue}>{safeText(data.Grade)}</Text>
            </View>
          )}
        </View>

        {/* Rubrics */}
        <Text style={s.sectionHead}>OBSERVER EVALUATION CRITERIA</Text>
        {renderRubricSection("Classroom Management", data?.classroomManagement)}
        {renderRubricSection("Planning & Execution", data?.planningAndExecution)}
        {renderRubricSection("Student Engagement & Behavioral Climate", data?.studentEngagement)}
        {renderRubricSection("Instruction & Facilitation", data?.instructionAndFacilitation)}

        {/* Observer Feedback */}
        {Array.isArray(data?.ObserverFeedback) && data.ObserverFeedback.length > 0 && (
          <View wrap={false} style={{ marginTop: 6 }}>
            <Text style={s.sectionHead}>OBSERVER FEEDBACK NOTES</Text>
            {data.ObserverFeedback.map((fb, idx) => (
              <View key={idx} style={s.qBox}>
                <Text style={s.qLabel}>{safeText(fb?.question, `Note #${idx + 1}`)}</Text>
                <Text style={s.qValue}>{safeText(fb?.answer, "No feedback provided.")}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Teacher Reflection Section */}
        <View wrap={false} style={{ marginTop: 8 }}>
          <Text style={s.sectionHead}>TEACHER REFLECTION &amp; KEY LEARNINGS</Text>
          {data?.isTeacherCompletes && Array.isArray(data?.TeacherFeedback) && data.TeacherFeedback.length > 0 ? (
            data.TeacherFeedback.map((tf, idx) => (
              <View key={idx} style={s.qBox}>
                <Text style={s.qLabel}>{safeText(tf?.question, `Reflection Prompt #${idx + 1}`)}</Text>
                <Text style={s.qValue}>{safeText(tf?.answer)}</Text>
              </View>
            ))
          ) : (
            <View style={s.qBox}>
              <Text style={[s.qValue, { color: C.gray }]}>
                {data?.isTeacherCompletes
                  ? "Reflection marked as completed with no additional notes recorded."
                  : "Awaiting Teacher Reflection — this section will update once the teacher submits their reflection."}
              </Text>
            </View>
          )}
        </View>

        {/* Footer */}
        <View style={s.footer} fixed>
          <Text style={s.footerText}>{schoolTitle} Evaluation System | Confidential Document</Text>
          <Text
            style={s.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
};

export default CoScholasticDoc;

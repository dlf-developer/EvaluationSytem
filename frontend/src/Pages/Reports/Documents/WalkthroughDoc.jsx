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
import { PDF_FONT } from "../pdfFonts"; // registers NotoSansDevanagari (Hindi + Latin)
import { WALKTHROUGH_QUESTIONS } from "../../Forms/FormInside/walkthroughQuestions";

const safeText = (val, fallback = "—") => {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "object") {
    return val.name || val.className || val.label || val.title || fallback;
  }
  return String(val);
};

function WalkthroughDoc({ data }) {
  const { showCrest, logoSrc, bannerSrc } = resolvePdfSchoolHeader();

  const RenderData = ({ keyName, keylenght }) => {
    const rows = Array.isArray(data?.[keyName]) ? data[keyName] : [];
    return (
      <>
        {rows.map((item, index) => (
          <View key={item?._id || index} style={{ flexDirection: "row" }}>
            <View
              style={{
                borderRightWidth: 1,
                borderBottomWidth: index + keylenght === 12 ? 0 : 1,
                padding: 5,
                width: "10%",
              }}
            >
              <Text style={styles.Question}>{index + keylenght}</Text>
            </View>

            <View
              style={{
                borderRightWidth: 1,
                padding: 6,
                borderBottomWidth: index + keylenght === 12 ? 0 : 1,
                width: "70%",
              }}
            >
              <Text style={styles.Question}>
                {safeText(item?.question, WALKTHROUGH_QUESTIONS[keyName]?.[index] || `Criterion ${index + keylenght}`)}
              </Text>
            </View>

            <View
              style={{
                padding: 5,
                borderBottomWidth: index + keylenght === 12 ? 0 : 1,
                width: "20%",
              }}
            >
              <Text style={styles.boldText}>{safeText(item?.answer)}</Text>
            </View>
          </View>
        ))}
      </>
    );
  };

  const RenderFeedbackQuestion = ({ keyName }) => {
    const rows = Array.isArray(data?.[keyName]) ? data[keyName] : [];
    return (
      <View style={{ flexDirection: "row", flexWrap: "wrap", borderTopWidth: 1 }}>
        {rows.map((item, index) => (
          <React.Fragment key={index}>
            <View
              style={{
                borderRightWidth: 1,
                borderBottomWidth: 1,
                padding: 5,
                width: "20%",
                minHeight: 120,
              }}
            >
              <Text style={styles.boldText}>{index + 1}</Text>
            </View>

            <View
              style={{
                borderBottomWidth: 1,
                padding: 5,
                width: "80%",
              }}
            >
              <Text style={styles.Question}>
                {safeText(item?.question, WALKTHROUGH_QUESTIONS[keyName]?.[index] || `Prompt #${index + 1}`)}
              </Text>

              <Text style={[styles.boldText, { marginTop: 6 }]}>
                {safeText(item?.answer)}
              </Text>
            </View>
          </React.Fragment>
        ))}
      </View>
    );
  };

  return (
    <Document>
      {/* PAGE 1 */}
      <Page size="A4" style={styles.page}>
        <View style={styles.container}>
          <View style={styles.section}>
            {showCrest && logoSrc ? <Image src={logoSrc} style={styles.logo} /> : null}
            {bannerSrc ? <Image src={bannerSrc} style={styles.logoBanner} /> : null}
          </View>

          <View style={styles.centered}>
            <Text style={styles.title}>
              VIRTUAL CLASSROOM WALK-THROUGH PROFORMA
            </Text>
          </View>

          {/* General Details */}
          <View style={styles.generalBox}>
            {[
              {
                question: "Name of Observer",
                ans: safeText(data?.createdBy),
              },
              {
                question: "Name of the Teacher",
                ans: safeText(data?.grenralDetails?.NameoftheVisitingTeacher),
              },
              {
                question: "Date",
                ans: data?.grenralDetails?.DateOfObservation
                  ? getAllTimes(data.grenralDetails.DateOfObservation)?.formattedDate2 || "—"
                  : "—",
              },
              { question: "Class", ans: safeText(data?.grenralDetails?.className) },
              { question: "Subject", ans: safeText(data?.grenralDetails?.Subject) },
              { question: "Section", ans: safeText(data?.grenralDetails?.Section) },
            ].map((item, index) => (
              <View key={index} style={{ width: "50%", marginBottom: 8 }}>
                <Text style={styles.Question}>
                  {item.question}:{" "}
                  <Text style={styles.boldText}>{item.ans}</Text>
                </Text>
              </View>
            ))}
          </View>

          {/* Question Table */}
          <View style={styles.table}>
            <View style={styles.tableHeaderRow}>
              <Text style={styles.headerCellSmall}>Sr. No</Text>
              <Text style={styles.headerCellLarge}>ITEM</Text>
              <Text style={styles.headerCellMedium}>REMARKS</Text>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.centerText}>ESSENTIAL AGREEMENTS</Text>
            </View>
            <RenderData keyName="essentialAggrements" keylenght={1} />

            <View style={styles.sectionHeader}>
              <Text style={styles.centerText}>PLANNING AND PREPARATION</Text>
            </View>
            <RenderData keyName="planingAndPreparation" keylenght={6} />
          </View>
        </View>
      </Page>

      {/* PAGE 2 */}
      <Page size="A4" style={styles.page}>
        <View style={styles.container}>
          <View style={styles.table}>
            <View style={styles.sectionHeader}>
              <Text style={styles.centerText}>CLASSROOM ENVIRONMENT</Text>
            </View>
            <RenderData keyName="classRoomEnvironment" keylenght={13} />

            <View style={styles.sectionHeader}>
              <Text style={styles.centerText}>INSTRUCTION</Text>
            </View>
            <RenderData keyName="instruction" keylenght={18} />
          </View>

          {/* Evaluation Summary */}
          <View style={[styles.generalBox, { backgroundColor: "#f0fdf4", borderColor: "#bbf7d0", marginTop: 15 }]}>
            <View style={{ width: "100%", marginBottom: 10 }}>
               <Text style={[styles.boldText, { fontSize: 13, color: "#166534" }]}>Evaluation Summary</Text>
            </View>
            {[
              { question: "Total Score", ans: `${data?.totalScores ?? 0} / ${data?.scoreOutof ?? 0}` },
              { question: "Percentage", ans: `${data?.percentageScore ?? 0}%` },
              { question: "Grade", ans: data?.Grade || "-" },
              { question: "N/A Parameters", ans: data?.NumberofParametersNotApplicable ?? 0 },
            ].map((item, index) => (
              <View key={index} style={{ width: "25%", marginBottom: 4 }}>
                <Text style={styles.Question}>
                   {item.question}
                </Text>
                <Text style={[styles.boldText, { marginTop: 4, color: "#166534" }]}>
                   {item.ans}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Page>

      {/* PAGE 3 */}
      <Page size="A4" style={styles.page}>
        <View style={styles.container}>
          <View style={styles.table}>
            <View style={styles.sectionHeader}>
              <Text style={styles.centerText}>
                ACADEMIC HEAD / COORDINATOR'S / HOD'S FEEDBACK
              </Text>
            </View>
            <RenderFeedbackQuestion keyName="ObserverFeedback" />

            <View style={styles.sectionHeader}>
              <Text style={styles.centerText}>TEACHER'S REFLECTION</Text>
            </View>
            <RenderFeedbackQuestion keyName="TeacherFeedback" />
          </View>

          <View style={{ flexDirection: "row", marginTop: 20 }}>
            <Text style={styles.Question}>Principal's Signature</Text>
            <View
              style={{ width: 120, borderBottomWidth: 1, marginLeft: 10 }}
            />
          </View>
        </View>
      </Page>
    </Document>
  );
}

export default WalkthroughDoc;

/* ===================== STYLES ===================== */

const styles = StyleSheet.create({
  page: {
    backgroundColor: "#fff",
    padding: 20,
  },
  container: {
    borderWidth: 1,
    padding: 15,
  },
  section: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    width: 90,
    height: 100,
  },
  logoBanner: {
    width: 250,
    height: 70,
  },
  centered: {
    alignItems: "center",
    marginVertical: 10,
  },
  title: {
    fontSize: 12,
    fontFamily: PDF_FONT,
  },
  generalBox: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderWidth: 1,
    padding: 8,
    marginBottom: 15,
  },
  table: {
    borderWidth: 1,
  },
  tableHeaderRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
  },
  headerCellSmall: {
    width: "10%",
    fontSize: 14,
    padding: 5,
    borderRightWidth: 1,
    fontFamily: PDF_FONT,
  },
  headerCellLarge: {
    width: "70%",
    fontSize: 14,
    padding: 5,
    borderRightWidth: 1,
    fontFamily: PDF_FONT,
  },
  headerCellMedium: {
    width: "20%",
    padding: 5,
    fontSize: 14,
    fontFamily: PDF_FONT,
  },
  sectionHeader: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    padding: 5,
  },
  centerText: {
    fontSize: 14,
    textAlign: "center",
    fontFamily: PDF_FONT,
  },
  Question: {
    fontSize: 11,
    fontFamily: PDF_FONT,
  },
  boldText: {
    fontSize: 11,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
  },
});

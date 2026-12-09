import ReactPDF, { PDFViewer } from "@react-pdf/renderer";
import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useParams } from "react-router-dom";
import { GetWalkThroughForm } from "../../redux/Form/classroomWalkthroughSlice";
import WalkthroughDoc from "./Documents/WalkthroughDoc";
import { DownloadOutlined } from "../../Components/UI/Icons";
import { Button, Spin, message } from "../../Components/UI";
import { Box, Flex, Heading } from "@chakra-ui/react";
import TeacherWalkthroughshow from "./TeacherWalkthroughshow";
import { recordFileDownloadAudit } from "../../Utils/auditLogger";

function ClassroomWalkthroughReader() {
  const Id = useParams().id;
  const dispatch = useDispatch();
  const [isDownloading, setIsDownloading] = useState(false);

  const { formDataList, loading } = useSelector(
    (state) => state?.walkThroughForm,
  );

  const downloadPDF = async () => {
    if (!formDataList?._id || isDownloading) return;
    setIsDownloading(true);
    try {
      const blob = await ReactPDF.pdf(
        <WalkthroughDoc data={formDataList} />,
      ).toBlob();
      const url = URL.createObjectURL(blob);

      // Trigger download
      const link = document.createElement("a");
      link.href = url;
      const pdfName = `classroom-walkthrough-${Id}.pdf`;
      link.download = pdfName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Clean up the object URL
      URL.revokeObjectURL(url);

      recordFileDownloadAudit({
        fileName: pdfName,
        fileType: "PDF",
        module: "Classroom Walkthrough",
        extraDetails: `Form ID: ${Id}`,
      });
    } catch (err) {
      console.error("Failed to generate Classroom Walkthrough PDF:", err);
      message.error(
        err?.message || "Failed to generate Classroom Observation PDF. Please try again."
      );
    } finally {
      setIsDownloading(false);
    }
  };

  useEffect(() => {
    if (Id) {
      dispatch(GetWalkThroughForm(Id));
    }
  }, [dispatch, Id]);

  return (
    <Box>
      <Box position="relative">
        <Flex justify="space-between" align="center" mb={6}>
          <Heading size="lg" color="gray.800">
            Classroom Walkthrough Report
          </Heading>
          <Button
            type="primary"
            size="large"
            loading={isDownloading}
            disabled={loading || !formDataList?._id || isDownloading}
            onClick={downloadPDF}
            style={{ borderRadius: "8px", background: "#1a4d2e" }}
          >
            <DownloadOutlined /> {isDownloading ? "Generating PDF..." : "Download PDF"}
          </Button>
        </Flex>

        {loading && (
          <Flex
            justify="center"
            align="center"
            position="absolute"
            inset={0}
            bg="whiteAlpha.800"
            zIndex={20}
            borderRadius="2xl"
          >
            <Spin size="large" />
          </Flex>
        )}

        <TeacherWalkthroughshow />

        <Box
          bg="white"
          p={6}
          borderRadius="2xl"
          boxShadow="sm"
          borderWidth="1px"
          borderColor="gray.100"
          mt={8}
        >
          <Heading size="md" mb={6} color="gray.800">
            Print Preview
          </Heading>
          <Box
            borderRadius="xl"
            overflow="hidden"
            borderWidth="1px"
            borderColor="gray.200"
          >
            {!loading && formDataList?._id ? (
              <PDFViewer
                style={{ width: "100%", height: "800px", border: "none" }}
              >
                <WalkthroughDoc data={formDataList} />
              </PDFViewer>
            ) : (
              <Flex justify="center" align="center" h="400px">
                <Spin size="large" />
              </Flex>
            )}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

export default ClassroomWalkthroughReader;

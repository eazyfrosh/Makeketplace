"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { jsPDF } from "jspdf";
import { toPng } from "html-to-image";
import { Button } from "@/components/airline/ui/button";
import { downloadBoardingPassPdf, downloadItineraryPdf } from "./itinerary-pdf";
import type { Booking } from "@/lib/airline/types";

interface DownloadPdfButtonProps {
  label?: string;
  targetSelector?: string;
  filename?: string;
  booking?: Booking;
  boardingPass?: { booking: Booking; legIndex: number };
}

interface PdfImageOverlay {
  dataUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  objectFit: string;
}

interface PdfPageRange {
  start: number;
  height: number;
}

const DESKTOP_EXPORT_WIDTH_PX = 718;

function readBlobAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function waitForImage(image: HTMLImageElement) {
  if (image.complete) {
    return image.naturalWidth > 0 ? Promise.resolve() : Promise.reject(new Error("Image failed to load"));
  }

  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error("Image load timed out")), 8000);
    image.addEventListener("load", () => {
      window.clearTimeout(timeout);
      resolve();
    }, { once: true });
    image.addEventListener("error", () => {
      window.clearTimeout(timeout);
      reject(new Error("Image failed to load"));
    }, { once: true });
  });
}

function showAirlineFallback(image: HTMLImageElement) {
  const logo = image.closest<HTMLElement>("[data-airline-logo]");
  const fallback = logo?.querySelector<HTMLElement>("[data-airline-logo-fallback]");
  if (!fallback) return false;
  fallback.style.opacity = "1";
  fallback.setAttribute("aria-hidden", "false");
  image.remove();
  return true;
}

async function embedExportImage(image: HTMLImageElement) {
  const src = image.currentSrc || image.src;
  if (!src) throw new Error("Image has no source");

  if (!src.startsWith("data:")) {
    const response = await fetch(src, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Image request failed with ${response.status}`);
    image.removeAttribute("srcset");
    image.removeAttribute("crossorigin");
    image.src = await readBlobAsDataUrl(await response.blob());
  }

  await waitForImage(image);
}

function preparePdfImageOverlays(root: HTMLElement): PdfImageOverlay[] {
  const rootRect = root.getBoundingClientRect();

  return [...root.querySelectorAll<HTMLImageElement>("img")].flatMap((image) => {
    const dataUrl = image.src;
    const match = /^data:image\/(png|jpe?g|webp)[;,]/i.exec(dataUrl);
    const rect = image.getBoundingClientRect();
    if (!match || rect.width <= 0 || rect.height <= 0) return [];
    const objectFit = window.getComputedStyle(image).objectFit;

    // Safari can drop <img> elements while html-to-image rasterizes its SVG.
    // Keep their layout space, hide them from that raster, and add the exact
    // embedded bytes to the PDF directly after the page background is drawn.
    image.style.opacity = "0";
    return [{
      dataUrl,
      x: rect.left - rootRect.left,
      y: rect.top - rootRect.top,
      width: rect.width,
      height: rect.height,
      objectFit,
    }];
  });
}

function loadDataUrlImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Unable to compose PDF image"));
    image.src = dataUrl;
  });
}

function planPdfPages(root: HTMLElement, contentHeightPx: number, maxPageHeightPx: number): PdfPageRange[] {
  const rootRect = root.getBoundingClientRect();
  const keepTogetherBlocks = [...root.querySelectorAll<HTMLElement>("[data-pdf-keep-together]")]
    .map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        start: rect.top - rootRect.top,
        end: rect.bottom - rootRect.top,
      };
    })
    .filter((block) => block.end > block.start && block.end - block.start <= maxPageHeightPx)
    .sort((a, b) => a.start - b.start);
  const pages: PdfPageRange[] = [];
  let pageStart = 0;

  while (pageStart < contentHeightPx) {
    let pageEnd = Math.min(pageStart + maxPageHeightPx, contentHeightPx);
    const splitBlock = keepTogetherBlocks.find(
      (block) => block.start > pageStart + 1 && block.start < pageEnd && block.end > pageEnd
    );
    if (splitBlock) pageEnd = splitBlock.start;
    if (pageEnd <= pageStart + 1) pageEnd = Math.min(pageStart + maxPageHeightPx, contentHeightPx);
    pages.push({ start: pageStart, height: pageEnd - pageStart });
    pageStart = pageEnd;
  }

  return pages;
}

async function flattenPageImages(
  backgroundDataUrl: string,
  overlays: PdfImageOverlay[],
  pageStartPx: number,
  pageWidthPx: number,
  pageHeightPx: number
) {
  const background = await loadDataUrlImage(backgroundDataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = background.naturalWidth;
  canvas.height = background.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create PDF canvas");

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(background, 0, 0);
  const scaleX = canvas.width / pageWidthPx;
  const scaleY = canvas.height / pageHeightPx;
  const pageEndPx = pageStartPx + pageHeightPx;

  for (const overlay of overlays) {
    if (overlay.y + overlay.height <= pageStartPx || overlay.y >= pageEndPx) continue;
    const image = await loadDataUrlImage(overlay.dataUrl);
    const boxX = overlay.x * scaleX;
    const boxY = (overlay.y - pageStartPx) * scaleY;
    const boxWidth = overlay.width * scaleX;
    const boxHeight = overlay.height * scaleY;

    // Match the browser's object-contain layout when repainting logos. Drawing
    // every source into the full square box distorts wide airline marks on
    // iOS and moves the artwork away from the position shown on screen.
    if (overlay.objectFit === "contain") {
      const imageScale = Math.min(boxWidth / image.naturalWidth, boxHeight / image.naturalHeight);
      const drawWidth = image.naturalWidth * imageScale;
      const drawHeight = image.naturalHeight * imageScale;
      context.drawImage(
        image,
        boxX + (boxWidth - drawWidth) / 2,
        boxY + (boxHeight - drawHeight) / 2,
        drawWidth,
        drawHeight
      );
    } else {
      context.drawImage(image, boxX, boxY, boxWidth, boxHeight);
    }
  }

  return canvas.toDataURL("image/png");
}

export function DownloadPdfButton({
  label = "Download PDF",
  targetSelector = ".printable-itinerary",
  filename = "skybook-itinerary.pdf",
  booking,
  boardingPass,
}: DownloadPdfButtonProps) {
  const [isDownloading, setIsDownloading] = useState(false);

  async function downloadPdf() {
    if (isDownloading) return;
    if (boardingPass) {
      setIsDownloading(true);
      try {
        await downloadBoardingPassPdf(boardingPass.booking, boardingPass.legIndex, filename);
      } catch (error) {
        console.error("Unable to download boarding pass PDF", error);
        window.alert("The boarding pass PDF could not be downloaded. Please try again.");
      } finally {
        setIsDownloading(false);
      }
      return;
    }
    if (booking) {
      setIsDownloading(true);
      try {
        await downloadItineraryPdf(booking, filename);
      } catch (error) {
        console.error("Unable to download itinerary PDF", error);
        window.alert("The PDF could not be downloaded. Please try again.");
      } finally {
        setIsDownloading(false);
      }
      return;
    }
    const source = document.querySelector<HTMLElement>(targetSelector);
    if (!source) {
      window.alert("The PDF content is not available yet. Please try again.");
      return;
    }

    setIsDownloading(true);
    let captureViewport: HTMLDivElement | null = null;

    try {
      // Capture one A4 page at a time. A single tall browser canvas can be
      // scaled down or clipped, which loses the bottom of long itineraries.
      const exportRoot = source.cloneNode(true) as HTMLElement;
      exportRoot.classList.remove("hidden");
      exportRoot.classList.remove("print:block");
      exportRoot.classList.remove("print:bg-white", "print:text-black");
      captureViewport = document.createElement("div");
      // Use an explicit desktop-sized pixel surface. Mobile Safari can clamp a
      // fixed element that is wider than its visual viewport, which previously
      // captured only the left side of the itinerary.
      captureViewport.style.position = "absolute";
      captureViewport.style.left = `${window.scrollX}px`;
      captureViewport.style.top = `${window.scrollY}px`;
      captureViewport.style.width = `${DESKTOP_EXPORT_WIDTH_PX}px`;
      captureViewport.style.minWidth = `${DESKTOP_EXPORT_WIDTH_PX}px`;
      captureViewport.style.maxWidth = `${DESKTOP_EXPORT_WIDTH_PX}px`;
      captureViewport.style.overflow = "hidden";
      captureViewport.style.backgroundColor = "#ffffff";
      captureViewport.style.zIndex = "9999";
      captureViewport.style.pointerEvents = "none";
      exportRoot.style.position = "absolute";
      exportRoot.style.left = "0";
      exportRoot.style.top = "0";
      exportRoot.style.width = `${DESKTOP_EXPORT_WIDTH_PX}px`;
      exportRoot.style.minWidth = `${DESKTOP_EXPORT_WIDTH_PX}px`;
      exportRoot.style.maxWidth = `${DESKTOP_EXPORT_WIDTH_PX}px`;
      exportRoot.style.boxSizing = "border-box";
      if (source.classList.contains("printable-itinerary")) {
        exportRoot.style.backgroundColor = "#ffffff";
        exportRoot.style.color = "#000000";
      }
      captureViewport.appendChild(exportRoot);
      document.body.appendChild(captureViewport);

      // Embed every image before html-to-image serializes the page. iOS Safari
      // can omit images fetched while it rasterizes the temporary SVG. If an
      // airline image still cannot be embedded, reveal its branded code badge
      // so the exported itinerary never contains an empty logo box.
      await Promise.all(
        [...exportRoot.querySelectorAll<HTMLImageElement>("img")].map(async (image) => {
          try {
            await embedExportImage(image);
          } catch (error) {
            if (!showAirlineFallback(image)) throw error;
          }
        })
      );

      await document.fonts.ready;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      pdf.setDisplayMode("fullpage", "single", null);
      const horizontalMargin = 15;
      const verticalMargin = 10;
      const pageWidth = 210 - horizontalMargin * 2;
      const pageHeight = 297 - verticalMargin * 2;
      const widthPx = DESKTOP_EXPORT_WIDTH_PX;
      const contentHeightPx = Math.ceil(Math.max(exportRoot.scrollHeight, exportRoot.getBoundingClientRect().height));
      if (!widthPx || !contentHeightPx) throw new Error("PDF content has no visible dimensions");
      const pageHeightPx = Math.floor((widthPx * pageHeight) / pageWidth);
      const pages = planPdfPages(exportRoot, contentHeightPx, pageHeightPx);
      const imageOverlays = preparePdfImageOverlays(exportRoot);
      captureViewport.style.width = `${widthPx}px`;

      for (let page = 0; page < pages.length; page += 1) {
        const pageRange = pages[page];
        captureViewport.style.height = `${pageRange.height}px`;
        exportRoot.style.top = `${-pageRange.start}px`;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const imageData = await toPng(captureViewport, {
          width: widthPx,
          height: pageRange.height,
          backgroundColor: "#ffffff",
          pixelRatio: 2,
          skipAutoScale: true,
          cacheBust: true,
          style: {
            position: "relative",
            left: "0",
            top: "0",
            width: `${widthPx}px`,
            minWidth: `${widthPx}px`,
            maxWidth: `${widthPx}px`,
            overflow: "hidden",
          },
        });
        const flattenedPage = await flattenPageImages(
          imageData,
          imageOverlays,
          pageRange.start,
          widthPx,
          pageRange.height
        );
        if (page > 0) pdf.addPage();
        const renderedHeight = (pageRange.height / pageHeightPx) * pageHeight;
        pdf.addImage(flattenedPage, "PNG", horizontalMargin, verticalMargin, pageWidth, renderedHeight);
      }

      pdf.save(filename);
    } catch (error) {
      console.error("Unable to download PDF", error);
      window.alert("The PDF could not be downloaded. Please try again.");
    } finally {
      captureViewport?.remove();
      setIsDownloading(false);
    }
  }

  return (
    <Button data-tour="flight-download" variant="outline" onClick={downloadPdf} disabled={isDownloading} aria-busy={isDownloading}>
      {isDownloading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} {isDownloading ? "Preparing PDF…" : label}
    </Button>
  );
}

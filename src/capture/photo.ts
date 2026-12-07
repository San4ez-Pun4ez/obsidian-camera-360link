import { createImageCapture } from "./media";

export type CaptureSource = "still" | "frame";

export interface CaptureResult {
	blob: Blob;
	/** how the image was obtained, surfaced in the UI so a fallback is visible */
	source: CaptureSource;
}

/**
 * A full-resolution still when the driver and platform support
 * ImageCapture.takePhoto(), otherwise a frame grabbed from the video track.
 *
 * The fallback matters: several virtual cameras answer takePhoto with
 * "setPhotoOptions failed", and a camera can also refuse it while another
 * process holds the device. The caller reports which path was used, because a
 * silently degraded capture is worse than a visible one.
 *
 * `ImageCapture` is reached through `./media`, which declares the missing part of
 * the DOM for it: `(window as any).ImageCapture` is what the review flags as an
 * unsafe member access.
 */
export async function captureStill(
	stream: MediaStream,
	videoEl: HTMLVideoElement | null,
): Promise<CaptureResult> {
	const track = stream.getVideoTracks()[0];
	const capture = track ? createImageCapture(track) : null;

	if (capture && typeof capture.takePhoto === "function") {
		try {
			const blob = await capture.takePhoto();
			if (blob && blob.size > 0) return { blob, source: "still" };
		} catch (e) {
			console.warn("[camera-360link] takePhoto unavailable, using a video frame", e);
		}
	}

	return { blob: await grabFrame(videoEl), source: "frame" };
}

export async function grabFrame(videoEl: HTMLVideoElement | null): Promise<Blob> {
	if (!videoEl) throw new Error("Video element is unavailable");
	const width = videoEl.videoWidth;
	const height = videoEl.videoHeight;
	if (!width || !height) throw new Error("The camera has not delivered a frame yet, wait a moment");

	// the Obsidian helper instead of document.createElement: same element, and it
	// keeps the plugin free of raw document access the review objects to
	const canvas = createEl("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas 2D is unavailable");
	ctx.drawImage(videoEl, 0, 0, width, height);

	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error("Failed to encode the frame"))),
			"image/jpeg",
			0.95,
		);
	});
}

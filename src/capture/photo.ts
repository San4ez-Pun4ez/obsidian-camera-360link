/**
 * A full-resolution still when the driver and platform support
 * ImageCapture.takePhoto(), otherwise a frame grabbed from the video track.
 * The fallback matters: several virtual cameras answer takePhoto with
 * "setPhotoOptions failed", and that must not break the capture button.
 */
export async function captureStill(stream: MediaStream, videoEl: HTMLVideoElement | null): Promise<Blob> {
	const track = stream.getVideoTracks()[0];
	const ImageCaptureCtor = (window as any).ImageCapture;

	if (track && typeof ImageCaptureCtor === "function") {
		try {
			const capture = new ImageCaptureCtor(track);
			if (typeof capture.takePhoto === "function") {
				const blob: Blob = await capture.takePhoto();
				if (blob && blob.size > 0) return blob;
			}
		} catch (e) {
			console.warn("[camera-360link] takePhoto unavailable, using a video frame", e);
		}
	}

	return grabFrame(videoEl);
}

export async function grabFrame(videoEl: HTMLVideoElement | null): Promise<Blob> {
	if (!videoEl) throw new Error("Video element is unavailable");
	const width = videoEl.videoWidth;
	const height = videoEl.videoHeight;
	if (!width || !height) throw new Error("The camera has not delivered a frame yet, wait a moment");

	const canvas = document.createElement("canvas");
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

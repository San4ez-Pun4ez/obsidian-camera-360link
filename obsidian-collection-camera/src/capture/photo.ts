/**
 * A full-resolution still when the driver and platform support
 * ImageCapture.takePhoto(), otherwise a frame grabbed from the video track.
 * The fallback matters: some UVC drivers expose the video stream but reject
 * takePhoto, and that must not break the capture button.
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
			console.warn("[collection-camera] takePhoto unavailable, using video frame", e);
		}
	}

	return grabFrame(videoEl);
}

export async function grabFrame(videoEl: HTMLVideoElement | null): Promise<Blob> {
	if (!videoEl) throw new Error("Видеоэлемент недоступен");
	const width = videoEl.videoWidth;
	const height = videoEl.videoHeight;
	if (!width || !height) throw new Error("Камера ещё не отдала кадр, подожди секунду");

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas 2D недоступен");
	ctx.drawImage(videoEl, 0, 0, width, height);

	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error("Не удалось закодировать кадр"))),
			"image/jpeg",
			0.97,
		);
	});
}

export async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
	return blob.arrayBuffer();
}

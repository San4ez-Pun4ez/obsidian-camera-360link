/** image formats the plugin can write; the extension always follows the contents */
export type ImageFormat = "jpeg" | "webp" | "png";

export interface Shot {
	/** stable id for the session strip */
	id: string;
	/** optional quick tag chosen at capture time, empty by default */
	tag: string;
	/** vault path of the processed image referenced from the note */
	finalPath: string;
	/** vault path of the untouched capture, used to re-render with another preset */
	rawPath: string;
	/** object URL for the thumbnail in the strip */
	url: string;
	createdAt: number;
	/** note that was active when the photo was taken */
	noteTitle: string;
	/** folder the file landed in */
	folder: string;
	width: number;
	height: number;
}

export interface CameraDevice {
	deviceId: string;
	label: string;
	/** true for OBS, NVIDIA Broadcast, Animaze, FaceRig and vendor virtual devices */
	virtual?: boolean;
}

/**
 * A named snapshot of the adjustable camera state, bound to a device label
 * because deviceId changes between sessions.
 */
export interface CameraPreset {
	id: string;
	name: string;
	deviceLabel: string;
	pan?: number;
	tilt?: number;
	zoom?: number;
	focusMode?: string;
	focusDistance?: number;
	whiteBalanceMode?: string;
	colorTemperature?: number;
	brightness?: number;
	contrast?: number;
}

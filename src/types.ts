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
}

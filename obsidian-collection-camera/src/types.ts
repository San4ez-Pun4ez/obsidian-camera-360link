export interface Shot {
	/** stable id for the session strip */
	id: string;
	/** logical side of the item, e.g. "коробка спереди", "картридж" */
	side: string;
	/** vault path of the processed image referenced from the note */
	finalPath: string;
	/** vault path of the untouched capture, used to re-render with another preset */
	rawPath: string;
	/** object URL for the thumbnail in the strip */
	url: string;
	createdAt: number;
	/** note that was active when the shot was taken */
	noteTitle: string;
	/** platform folder the file landed in */
	platform: string;
	width: number;
	height: number;
}

export interface CameraDevice {
	deviceId: string;
	label: string;
}

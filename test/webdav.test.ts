import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	ancestorFolders,
	authorizationHeader,
	base64Utf8,
	encodePath,
	fileUrl,
	folderUrl,
	isAlreadyThere,
	isSuccess,
	normalizeBaseUrl,
	normalizeFolder,
	parentFolderOf,
	requestHeaders,
} from "../src/storage/webdav";

const CONFIG = {
	baseUrl: "https://nas.local:5006/camera/",
	username: "vit",
	password: "secret",
	folder: "Camera Captures",
};

test("trailing slashes are removed from the base url", () => {
	assert.equal(normalizeBaseUrl("https://nas.local/camera///"), "https://nas.local/camera");
	assert.equal(normalizeBaseUrl("  https://nas.local  "), "https://nas.local");
});

test("a folder is normalized into a/b form", () => {
	assert.equal(normalizeFolder("/Camera Captures/"), "Camera Captures");
	assert.equal(normalizeFolder("  a\\\\b//c  "), "a/b/c");
	assert.equal(normalizeFolder(""), "");
});

test("Cyrillic and spaces are percent-encoded, slashes are kept", () => {
	assert.equal(encodePath("Мой проект/фото №1.jpg"), "%D0%9C%D0%BE%D0%B9%20%D0%BF%D1%80%D0%BE%D0%B5%D0%BA%D1%82/%D1%84%D0%BE%D1%82%D0%BE%20%E2%84%961.jpg");
	assert.equal(encodePath("a/b/c.jpg"), "a/b/c.jpg");
	assert.equal(encodePath("/a//b/"), "a/b");
});

test("a file url joins the base, the folder and the path", () => {
	assert.equal(
		fileUrl(CONFIG, "PlayStation 1/note 1.jpg"),
		"https://nas.local:5006/camera/Camera%20Captures/PlayStation%201/note%201.jpg",
	);
});

test("an empty folder does not leave a double slash", () => {
	assert.equal(fileUrl({ ...CONFIG, folder: "" }, "a.jpg"), "https://nas.local:5006/camera/a.jpg");
});

test("a folder url is the same shape, for MKCOL", () => {
	assert.equal(folderUrl(CONFIG, "PlayStation 1"), "https://nas.local:5006/camera/Camera%20Captures/PlayStation%201");
});

test("base64 handles a non-latin password, which btoa alone cannot", () => {
	assert.equal(base64Utf8("vit:secret"), "dml0OnNlY3JldA==");
	// would throw InvalidCharacterError if passed to btoa directly
	assert.doesNotThrow(() => base64Utf8("витя:пароль"));
});

test("the auth header is Basic, and absent when no user is set", () => {
	assert.equal(authorizationHeader(CONFIG), "Basic dml0OnNlY3JldA==");
	assert.equal(authorizationHeader({ ...CONFIG, username: "  " }), null, "guest access has no header");
});

test("the content type is only sent when there is a body", () => {
	assert.deepEqual(requestHeaders(CONFIG), { Authorization: "Basic dml0OnNlY3JldA==" });
	assert.deepEqual(requestHeaders(CONFIG, "image/jpeg"), {
		Authorization: "Basic dml0OnNlY3JldA==",
		"Content-Type": "image/jpeg",
	});
});

test("2xx is success and 405 means the folder was there already", () => {
	assert.equal(isSuccess(200), true);
	assert.equal(isSuccess(201), true);
	assert.equal(isSuccess(404), false);
	assert.equal(isAlreadyThere(405), true);
	assert.equal(isAlreadyThere(409), true);
	assert.equal(isAlreadyThere(500), false);
});

test("every ancestor folder is created before the leaf", () => {
	assert.deepEqual(ancestorFolders("Camera Captures/Мой проект/PlayStation 1"), [
		"Camera Captures",
		"Camera Captures/Мой проект",
		"Camera Captures/Мой проект/PlayStation 1",
	]);
});

test("the parent of a file is its folder", () => {
	assert.equal(parentFolderOf("Camera Captures/PS1/note.jpg"), "Camera Captures/PS1");
	assert.equal(parentFolderOf("note.jpg"), "");
	assert.equal(parentFolderOf("/note.jpg"), "");
});

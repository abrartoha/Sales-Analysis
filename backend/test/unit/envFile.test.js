import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PUBLISHED_SECRETS } from "../../src/config/publishedSecrets.js";
import { SECRET_KEYS, readKey, replaceSecrets, setKey, unsafeSecretKeys } from "../../scripts/lib/envFile.js";

const [publishedAccess, publishedRefresh] = PUBLISHED_SECRETS;
const strong = "kq3vT9mXw2LrB8nZc5HdY7pFs4GjA6uE1oQiW0xVtRyU";

const file = (access, refresh) =>
  [
    "# InsightBrew",
    "PORT=4000",
    `ACCESS_TOKEN_SECRET=${access}`,
    `REFRESH_TOKEN_SECRET=${refresh}`,
    "EMAIL_PASS=abcd efgh ijkl mnop",
    "ANTHROPIC_API_KEY=sk-ant-not-a-real-key",
    "",
  ].join("\n");

describe("reading and setting keys in an env file", () => {
  it("reads a value with or without quotes, and knows a missing key from an empty one", () => {
    assert.equal(readKey("A=one\nB='two'\nC=\"three\"  \nD=\n", "A"), "one");
    assert.equal(readKey("A=one\nB='two'\nC=\"three\"  \nD=\n", "B"), "two");
    assert.equal(readKey("A=one\nB='two'\nC=\"three\"  \nD=\n", "C"), "three");
    assert.equal(readKey("A=one\nD=\n", "D"), "");
    assert.equal(readKey("A=one\n", "E"), undefined);
    // A commented-out line is not a setting.
    assert.equal(readKey("# A=one\n", "A"), undefined);
  });

  it("replaces the line for a key that is there and appends one that is not", () => {
    assert.equal(setKey("A=1\nB=2\n", "A", "9"), "A=9\nB=2\n");
    assert.equal(setKey("A=1\n", "B", "2"), "A=1\nB=2\n");
    // Characters that mean something to String.replace are stored as they are.
    assert.equal(setKey("A=1\n", "A", "$&-$1-$$"), "A=$&-$1-$$\n");
  });
});

describe("token secrets in an env file", () => {
  it("are unsafe when published, blank or missing", () => {
    assert.deepEqual(unsafeSecretKeys(file(publishedAccess, publishedRefresh)), [...SECRET_KEYS]);
    assert.deepEqual(unsafeSecretKeys(file(`"${publishedAccess}"`, strong)), ["ACCESS_TOKEN_SECRET"]);
    assert.deepEqual(unsafeSecretKeys(file(strong, "")), ["REFRESH_TOKEN_SECRET"]);
    assert.deepEqual(unsafeSecretKeys("PORT=4000\n"), [...SECRET_KEYS]);
    assert.deepEqual(unsafeSecretKeys(file(strong, `${strong}2`)), []);
  });

  it("are replaced with new random values, leaving every other line as it was", () => {
    const before = file(publishedAccess, publishedRefresh);
    const after = replaceSecrets(before);

    const access = readKey(after, "ACCESS_TOKEN_SECRET");
    const refresh = readKey(after, "REFRESH_TOKEN_SECRET");
    assert.ok(access.length >= 32 && refresh.length >= 32);
    assert.notEqual(access, refresh);
    assert.deepEqual(unsafeSecretKeys(after), []);

    const others = (text) => text.split("\n").filter((line) => !/^(ACCESS|REFRESH)_TOKEN_SECRET=/.test(line));
    assert.deepEqual(others(after), others(before));
  });

  it("can be replaced one at a time", () => {
    const after = replaceSecrets(file(publishedAccess, strong), ["ACCESS_TOKEN_SECRET"]);
    assert.notEqual(readKey(after, "ACCESS_TOKEN_SECRET"), publishedAccess);
    assert.equal(readKey(after, "REFRESH_TOKEN_SECRET"), strong);
  });

  it("are never the same twice", () => {
    const first = replaceSecrets(file("", ""));
    const second = replaceSecrets(file("", ""));
    assert.notEqual(readKey(first, "ACCESS_TOKEN_SECRET"), readKey(second, "ACCESS_TOKEN_SECRET"));
  });
});

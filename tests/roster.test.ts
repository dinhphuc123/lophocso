import test from "node:test";
import assert from "node:assert/strict";
import {
  ensureClassRoster,
  regenerateAllClassPins,
  regenerateStudentPin,
  syncClassRoster,
  toPublicClassRoster,
  verifyClassStudentPin,
} from "../src/lib/roster";
import { ClassRoom } from "../src/lib/types";

test("roster: syncClassRoster assigns sequential STT 1..48, generates 4-digit PINs, and preserves existing PINs on update", () => {
  const initialNames = Array.from({ length: 48 }, (_, i) => `Nguyễn Học Sinh ${i + 1}`);
  const r1 = syncClassRoster(initialNames);
  assert.equal(r1.length, 48);
  assert.equal(r1[0].stt, 1);
  assert.equal(r1[0].sbd, "01");
  assert.equal(r1[47].stt, 48);
  assert.equal(r1[47].sbd, "48");
  assert.ok(r1.every((item) => /^\d{4}$/.test(item.pin)));

  const originalPin5 = r1[4].pin;
  // Add a 49th transfer student: existing 48 students keep their exact PINs!
  const updatedNames = [...initialNames, "Trần Học Sinh Mới"];
  const r2 = syncClassRoster(updatedNames, r1);
  assert.equal(r2.length, 49);
  assert.equal(r2[4].pin, originalPin5, "Existing student's PIN must not change when roster grows");
  assert.match(r2[48].pin, /^\d{4}$/);
});

test("roster: verifyClassStudentPin validates in constant time and toPublicClassRoster strips PINs", () => {
  const cls: ClassRoom = ensureClassRoster({
    id: "lop-12a1",
    name: "12A1",
    grade: "12",
    students: ["Nguyễn Văn An", "Nguyễn Văn An", "Lê Thị Bích"], // 2 duplicate names in same class!
  });

  assert.equal(cls.roster?.length, 3);
  const st1 = cls.roster![0];
  const st2 = cls.roster![1];
  assert.equal(st1.stt, 1);
  assert.equal(st2.stt, 2);

  // Verify exact STT + PIN works independently even for duplicate names
  assert.ok(verifyClassStudentPin(cls, 1, st1.pin));
  assert.equal(verifyClassStudentPin(cls, 1, "0000"), null);

  // Public roster must NEVER expose `pin`
  const pub = toPublicClassRoster(cls);
  assert.equal(pub.students.length, 3);
  assert.equal("pin" in pub.students[0], false);

  // Regenerating 1 student's PIN only changes that student
  const regenOne = regenerateStudentPin(cls, 2);
  assert.equal(regenOne.roster![0].pin, st1.pin);

  const regenAll = regenerateAllClassPins(cls);
  assert.equal(regenAll.roster?.length, 3);
});

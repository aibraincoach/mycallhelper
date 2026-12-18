import { expect, test } from "@playwright/test";
import { splitFirstName } from "../lib/listening/first-name";

// Slice 63 (issue 119; from PR 159): STOP's first-word step keeps a leading title with the next word.
test("a leading title keeps the next word; everything else keeps one word", () => {
  expect(splitFirstName("Dr. Anne-Marie Fitzgerald-Wolfe")).toEqual({ first: "Dr. Anne-Marie", rest: " Fitzgerald-Wolfe" });
  for (const title of ["Dr", "dr.", "MR", "Mrs.", "ms", "Mx.", "Prof", "prof."])
    expect(splitFirstName(`${title} Jane Smith`).first).toBe(`${title} Jane`);
  expect(splitFirstName("Grandma Margaret")).toEqual({ first: "Grandma", rest: " Margaret" });
  expect(splitFirstName("Maximiliana-Bartholomea")).toEqual({ first: "Maximiliana-Bartholomea", rest: "" });
  // A name that is only a title, or a title and one word, stays as it is.
  expect(splitFirstName("Dr.")).toEqual({ first: "Dr.", rest: "" });
  expect(splitFirstName("Dr. Smith")).toEqual({ first: "Dr. Smith", rest: "" });
  // Not a title: a word that starts like one.
  expect(splitFirstName("Drew Barrymore").first).toBe("Drew");
  expect(splitFirstName("  Sarah   Lee ").first).toBe("Sarah");
});

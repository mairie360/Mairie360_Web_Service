// Operations the pinned BFF really serves. Since MAIR-401 the BFF reads the E-learning API, since BFF_Elearning#251
// (E-learning V2) it stores ratings and administers courses too, and the single BFF now un-completes a content
// (`completed: false` on `POST …/complete` marks its chapter as not completed). The shared catalogue hides a control
// whose callback is absent, so the page only wires the callbacks of the capabilities below.
export interface CatalogCapabilities {
  /** `POST /elearning/courses/{courseId}/rating` persists the learner's note. */
  courseRating: boolean;
  /** `POST`/`PATCH`/`DELETE /elearning/admin/courses…` create, edit and delete courses. */
  courseManagement: boolean;
}

/** What the BFF version pinned in package.json serves. */
export const pinnedBffCapabilities: CatalogCapabilities = {
  courseRating: true,
  courseManagement: true,
};

/** Every operation of the contract. */
export const fullCatalogCapabilities: CatalogCapabilities = {
  courseRating: true,
  courseManagement: true,
};

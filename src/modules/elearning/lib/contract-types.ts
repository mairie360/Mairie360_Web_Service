import type {
  AdminAgentsResponse,
  AdminCourseCreateBody,
  AdminStatsResponse,
  AdminUpload,
  AdminUploadBody,
  AgentIdentity,
  CompleteContentBody,
  CourseLearner,
  CourseLearnersResponse,
  ElearningCatalogResponse,
  ElearningCourse,
  ElearningProfileResponse,
  EnrolLearnersResponse,
  RatingSubmitResponse,
  TrainingTimeResponse,
} from '@mairie360/bff-mairie360-openapi/model';

/** The e-learning models of the published contract, under the `components['schemas']` shape the section reads. */
export type components = {
  schemas: {
    AdminAgentsResponse: AdminAgentsResponse;
    AdminCourseCreateBody: AdminCourseCreateBody;
    AdminUpload: AdminUpload;
    AdminUploadBody: AdminUploadBody;
    AdminStatsResponse: AdminStatsResponse;
    AgentIdentity: AgentIdentity;
    CompleteContentBody: CompleteContentBody;
    CourseLearner: CourseLearner;
    CourseLearnersResponse: CourseLearnersResponse;
    ElearningCatalogResponse: ElearningCatalogResponse;
    ElearningCourse: ElearningCourse;
    ElearningProfileResponse: ElearningProfileResponse;
    EnrolLearnersResponse: EnrolLearnersResponse;
    RatingSubmitResponse: RatingSubmitResponse;
    TrainingTimeResponse: TrainingTimeResponse;
  };
};

import type {
  CalendarAssignee,
  CalendarBootstrapResponse,
  CalendarCategory,
  CalendarEvent,
  CreateCalendarEventBody,
  UpdateCalendarEventApprovalBody,
  UpdateCalendarEventParticipationBody,
} from '@mairie360/bff-mairie360-openapi/model';

/** The calendar models of the published contract, under the `components['schemas']` shape the section reads. */
export type components = {
  schemas: {
    CalendarAssignee: CalendarAssignee;
    CalendarBootstrapResponse: CalendarBootstrapResponse;
    CalendarCategory: CalendarCategory;
    CalendarEvent: CalendarEvent;
    CreateCalendarEventBody: CreateCalendarEventBody;
    UpdateCalendarEventApprovalBody: UpdateCalendarEventApprovalBody;
    UpdateCalendarEventParticipationBody: UpdateCalendarEventParticipationBody;
  };
};

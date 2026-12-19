@auth @ops
Feature: Admins run reports and have them made on a schedule
  Admins run any of six reports (sales summary, rider performance, merchant performance, promo
  performance, area demand and payout statements) for the days they choose, or schedule one daily,
  weekly or monthly in Manila time (admin canvas "Reports"; docs/BUSINESS.md §9). Files are CSV,
  Excel or PDF, kept privately for 90 days and downloaded only through KlikGo, and every download
  is in the activity log. A schedule goes only to people who can open Reports, who get a notice in
  KlikGo when it is ready (there is no email yet). Nothing is deleted: "Delete" stops a schedule,
  keeps its past files, and can be undone.

  @jobs
  Scenario: A weekly report is made by the background job and sent to its recipient
    Given an admin is signed in
    When the admin schedules "Weekly rider board" as a weekly rider performance report on Friday at 6 AM in Excel for themselves
    Then the Reports list shows "Weekly rider board" as "scheduled"
    When "Weekly rider board" falls due and the platform runs its background jobs
    Then "Weekly rider board" was made for the 7 days before and sent to 1 person
    And the admin is told in KlikGo that "Weekly rider board" is ready
    And the Reports list shows "Weekly rider board" as "delivered"
    When the admin downloads the latest "Weekly rider board" file
    Then the file is an Excel workbook named like "klikgo-rider-performance-"
    And the audit log records "report.download" by the admin

  Scenario: A weekly report needs a day of the week
    Given an admin is signed in
    When the admin schedules a weekly report without a day of the week
    Then the request is refused with code "VALIDATION_FAILED"

  Scenario: Reports only go to people who can open Reports
    Given an admin is signed in
    And the Makati coordinator is signed in
    When the admin schedules "Coordinator digest" for the coordinator
    Then the request is refused with code "VALIDATION_FAILED"
    When the coordinator opens the Reports list
    Then the request is refused with code "FORBIDDEN"

  Scenario: Deleting a schedule stops it, and it can be restored
    Given an admin is signed in
    And the admin scheduled "Month-end close" as a monthly sales summary on the 1st at 9 AM in PDF for themselves
    When the admin stops "Month-end close" because "Finance closes in the ERP now"
    Then the stopped Reports list shows "Month-end close"
    And the audit log records "report_schedule.stop" by the admin because "Finance closes in the ERP now"
    When the admin restores "Month-end close" because "ERP rollout delayed"
    Then the Reports list shows "Month-end close" as "scheduled"

  Scenario: Pausing a schedule keeps it listed as paused
    Given an admin is signed in
    And the admin scheduled "Month-end close" as a monthly sales summary on the 1st at 9 AM in PDF for themselves
    When the admin pauses "Month-end close" because "Holiday freeze"
    Then the Reports list shows "Month-end close" as "paused"
    And the audit log records "report_schedule.pause" by the admin because "Holiday freeze"

  Scenario: An admin runs the sales summary for the last 7 days and downloads it as CSV
    Given an admin is signed in
    When the admin runs the sales summary for the last 7 days as CSV
    Then the report is made with 7 rows
    And the audit log records "report.run" by the admin
    When the admin downloads that report
    Then the file is a CSV that starts with "Day,Orders,Gross sales"

  Scenario: Reports can't cover days that haven't happened
    Given an admin is signed in
    When the admin runs the sales summary for days next year
    Then the request is refused with code "VALIDATION_FAILED"

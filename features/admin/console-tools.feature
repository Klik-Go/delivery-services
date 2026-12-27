Feature: The console's tool pages (Phase 14.2f)
  Support messages, Low ratings, Invites, System status, Pilot KPIs and Settings use the same
  records look as the rest of the admin console. Their lists come whole from the server, so the
  page sorts codes into tabs, searches and pages them in the browser.

  Scenario Outline: an invite code shows where it stands
    Given an invite code that was <history>
    When the admin looks at the invite list
    Then the code reads "<status>"

    Examples:
      | history                                   | status   |
      | made and never sent                       | Not used |
      | texted to the waitlist                    | Texted   |
      | used after it was texted                  | Used     |
      | never used and past its expiry date       | Expired  |
      | used, and its expiry date has passed since | Used     |

  Scenario: searching a tool list ignores case and accents
    Given support messages from "Santo Niño" and "San Roque"
    When the coordinator searches for "nino"
    Then only the message from "Santo Niño" is listed

  Scenario: a list that got shorter stays on a page with rows
    Given 45 low ratings to follow up, 20 to a page
    And the coordinator is on page 3
    When 30 of them are marked as done
    Then the list shows page 1 with 15 ratings

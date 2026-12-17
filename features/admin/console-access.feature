@auth @ops
Feature: Admins manage who can do what in the console
  Admins invite staff, give a teammate only part of the admin or coordinator role, and take
  access away when someone leaves (admin canvas "Users", "Roles and permissions" and
  "Activity logs"; docs/BUSINESS.md §9 and §10). A custom role only switches console sections
  off: it can never reach beyond the role it is built on, and the database's row-level security
  stays the outer limit. Nobody is deleted: disabling an account ends its access on the next
  request and keeps its history. Every change needs a reason and lands in the activity log, and
  sign-ins are logged too.

  Scenario: An admin gives a teammate a marketing role that reaches only promo codes and tags
    Given an admin is signed in
    And a second admin "Mara Lim" is signed in
    When the admin adds the admin role "Marketing desk" with "promos.view, promos.edit, tags.view"
    Then the Roles list shows "Marketing desk" as a custom role with 3 permissions
    When the admin narrows Mara Lim to "Marketing desk" because "Runs marketing only"
    Then Mara Lim can open the Promo codes list
    But Mara Lim is refused the Orders list with code "FORBIDDEN"
    And Mara Lim is refused creating a promo code with code "FORBIDDEN"
    And the audit log records "user.update" by the admin because "Runs marketing only"

  Scenario: A custom role cannot reach beyond the role it is built on
    Given an admin is signed in
    When the admin adds the coordinator role "Night desk" with "orders.view, sales.view"
    Then the request is refused with code "VALIDATION_FAILED"

  Scenario: A role somebody holds is kept until they get another role
    Given an admin is signed in
    And a second admin "Mara Lim" is signed in
    And the admin added the admin role "Marketing desk" with "promos.view"
    And the admin narrowed Mara Lim to "Marketing desk" because "Runs marketing only"
    When the admin archives the role "Marketing desk" because "Campaign over"
    Then the request is refused with code "CONFLICT"
    When the admin gives Mara Lim full admin access back because "Back on the full team"
    And the admin archives the role "Marketing desk" because "Campaign over"
    Then the archived Roles list shows "Marketing desk"
    When the admin restores the role "Marketing desk" because "Campaign is back"
    Then the Roles list shows "Marketing desk" as a custom role with 1 permission

  Scenario: Disabling someone ends their access at once, and enabling gives it back
    Given an admin is signed in
    And a second admin "Mara Lim" is signed in
    When the admin disables Mara Lim because "Left the team"
    Then Mara Lim is refused the Promo codes list with code "FORBIDDEN"
    And the Users list shows Mara Lim as "disabled"
    When the admin enables Mara Lim because "Came back"
    Then Mara Lim can open the Promo codes list

  Scenario: An admin cannot lock themself out
    Given an admin is signed in
    When the admin disables their own account because "Testing"
    Then the request is refused with code "CONFLICT"

  Scenario: Users, roles and the activity log are for admins only
    Given the Makati coordinator is signed in
    When the coordinator opens the Users list
    Then the request is refused with code "FORBIDDEN"
    When the coordinator opens the Roles list
    Then the request is refused with code "FORBIDDEN"
    When the coordinator opens the Activity logs
    Then the request is refused with code "FORBIDDEN"

  Scenario: Sign-ins are in the activity log
    Given an admin is signed in
    When the admin opens today's sign-ins in the Activity logs
    Then the admin's own sign-in is listed

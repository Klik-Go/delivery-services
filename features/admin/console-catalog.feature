@auth @ops
Feature: Admins keep product tags, promo codes and allowed areas tidy
  Tags power search, filters and badges in the customer app; promo codes are KlikGo-funded
  discounts with caps; allowed areas are where KlikGo delivers (admin canvas "Product tags",
  "Promo codes", "Allowed areas"; docs/BUSINESS.md §5.5 and §9). Nothing is deleted: a tag is
  archived, a code or an area is paused, and each change keeps its reason in the activity log.
  Tags and codes are platform-wide, so only admins open them; coordinators see only their own
  areas and cannot change them.

  Scenario: An admin adds a tag, archives it and restores it
    Given an admin is signed in
    When the admin adds the dietary tag "Halal friendly" in green
    Then the Product tags list shows "Halal friendly" with the slug "halal-friendly"
    When the admin adds the badge tag "Halal friendly" in red
    Then the request is refused with code "CONFLICT"
    When the admin archives the tag "Halal friendly" because "Merged into Halal"
    Then the archived Product tags list shows "Halal friendly"
    When the admin restores the tag "Halal friendly" because "Merchants asked for it back"
    Then the Product tags list shows "Halal friendly" with the slug "halal-friendly"

  Scenario: Product tags and promo codes are for admins only
    Given the Makati coordinator is signed in
    When the coordinator opens the Product tags list
    Then the request is refused with code "FORBIDDEN"
    When the coordinator opens the Promo codes list
    Then the request is refused with code "FORBIDDEN"

  Scenario: An admin pauses a promo code and resumes it, giving reasons
    Given an admin is signed in
    And the admin created a ₱40.00-off promo code for Makati City
    When the admin pauses the promo code because "Budget review"
    Then the Promo codes list shows the code as "paused"
    When the admin resumes the promo code because "Budget approved"
    Then the Promo codes list shows the code as "active"
    And the promo code's recent activity reads "Budget approved", then "Budget review"

  Scenario: An admin cannot end a promo code before it starts
    Given an admin is signed in
    And the admin created a ₱40.00-off promo code for Makati City
    When the admin moves the promo code's end to the day before it starts because "Typo"
    Then the request is refused with code "VALIDATION_FAILED"

  Scenario: An admin opens a new area, then pauses it when riders run short
    Given an admin is signed in
    When the admin adds the barangay area "Poblacion Test" in "Makati City", "Metro Manila" launching in 30 days
    Then the Allowed areas list shows "Poblacion Test" as "coming_soon"
    When the admin opens the area "Poblacion Test" because "Riders are ready"
    Then the Allowed areas list shows "Poblacion Test" as "live"
    When the admin pauses the area "Poblacion Test" because "Riders ran short in the rain"
    Then the Allowed areas list shows "Poblacion Test" as "paused"

  Scenario: A coordinator sees only their own areas and cannot add one
    Given a coordinator of "San Fernando, Pampanga" is signed in
    When the coordinator opens the Allowed areas list
    Then the Allowed areas list holds only "San Fernando, Pampanga"
    When the coordinator adds the barangay area "Poblacion Test" in "Makati City", "Metro Manila" launching in 30 days
    Then the request is refused with code "FORBIDDEN"

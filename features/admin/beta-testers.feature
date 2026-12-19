@auth @ops @beta-testers
Feature: Admins keep the beta list of numbers that may use the test code
  While text messages are off, customers sign in with one shared test code. The owner keeps a
  list of the numbers taking part in the beta, and can switch on "beta list only" so the test
  code works for those numbers alone (owner request 2026-12-19, Phase 14.11). Removing a
  number only takes it off the list; the customer's account stays.

  Background:
    Given an admin is signed in

  Scenario: Add a number to the beta list
    When the admin adds "0917 555 0101" to the beta list labelled "Ate Lyn"
    Then the beta list shows "+639175550101" labelled "Ate Lyn"
    And the audit log records "beta_tester.add" by the admin

  Scenario: Remove a number from the beta list
    Given the admin has added "0917 555 0102" to the beta list
    When the admin removes "+639175550102" from the beta list
    Then the beta list does not show "+639175550102"
    And the audit log records "beta_tester.remove" by the admin

  Scenario: The switch cannot go on with an empty beta list
    Given the beta list is empty
    When the admin switches on beta list only
    Then the request is refused with code "VALIDATION_FAILED"

  @placeholder-otp
  Scenario: With beta list only on, a number that is not on the list is refused
    Given the admin has added "0917 555 0103" to the beta list
    And the admin has switched on beta list only
    And a new customer with a DITO mobile number
    When they sign in with their phone and the test code
    Then they are told their number is not on the beta list
    And they are not signed in

  @placeholder-otp
  Scenario: With beta list only on, a number on the list signs in
    Given a new customer with a DITO mobile number
    And the admin has added the customer's number to the beta list
    And the admin has switched on beta list only
    When they sign in with their phone and the test code
    Then they land on Home signed in with that number

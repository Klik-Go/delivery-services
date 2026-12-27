@auth
Feature: Moving between my stores
  An owner with several stores sees every store and where orders are waiting, because an order
  nobody confirms is cancelled after three minutes (docs/BUSINESS.md §5.4). Merchant pages open
  the store the owner opened last.

  Background:
    Given the pilot zone from the seed data
    And an owner of the stores "Lutong Bahay" and "Mangga ng Zambales" signed in with their authenticator app

  Scenario: The owner sees which store has an order waiting
    Given a customer has an order at "Mangga ng Zambales" waiting to be accepted
    When the owner opens their store list
    Then "Mangga ng Zambales" comes first with 1 order waiting
    And "Lutong Bahay" has no orders waiting
    And 1 order is waiting across their stores

  Scenario: An accepted order no longer counts as waiting
    Given a customer has an order at "Mangga ng Zambales" waiting to be accepted
    When the owner accepts that order with a 15 minute prep time
    And the owner opens their store list
    Then 0 orders are waiting across their stores

  Scenario: Merchant pages open the store the owner opened last
    When the owner opens the orders page of "Mangga ng Zambales"
    And the owner opens the merchant dashboard without naming a store
    Then the dashboard shows "Mangga ng Zambales"

  Scenario: Staff only see the store they work for
    Given a staff member of their store "Lutong Bahay" signed in with their authenticator app
    When the staff member opens their store list
    Then the staff member sees only "Lutong Bahay"

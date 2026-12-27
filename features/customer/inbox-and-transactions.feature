@auth @customer
Feature: Notifications inbox and transaction history
  A customer reads their order updates in an in-app inbox and can mark them read. Their
  payments, refunds and reward savings are listed with six months of spending, money in
  integer centavos (docs/BUSINESS.md §9, Phase 14.3).

  Scenario: Order updates arrive unread and can all be marked as read
    Given a new customer "Mika" signs in on their phone
    And "Mika" has 2 unread order updates
    Then "Mika"'s inbox shows 2 updates with 2 unread
    When "Mika" marks every update as read
    Then "Mika"'s inbox shows 2 updates with 0 unread

  Scenario: Nobody else can read a customer's updates
    Given a new customer "Mika" signs in on their phone
    And a new customer "Dodong" signs in on their phone
    And "Mika" has 1 unread order update
    Then "Dodong"'s inbox shows 0 updates with 0 unread

  Scenario: A delivered order shows up as a payment in the transaction history
    Given a new customer "Mika" signs in on their phone
    And "Mika" has had an order delivered
    Then "Mika"'s transactions list a completed payment of 23900 centavos for that order
    And "Mika"'s refunds list is empty
    And "Mika"'s spending covers the last 6 months

  Scenario: The monthly statement matches the Transactions screen
    Given a new customer "Mika" signs in on their phone
    And "Mika" has had an order delivered
    When "Mika" downloads this month's statement
    Then the statement is a PDF named for this month
    And the statement's totals match "Mika"'s Transactions screen for this month
    And the statement lists "Mika"'s delivered order

  Scenario: Nobody else can download a customer's statement
    Given a new customer "Mika" signs in on their phone
    And a new customer "Dodong" signs in on their phone
    And "Mika" has had an order delivered
    When "Dodong" downloads this month's statement
    Then the statement does not list "Mika"'s delivered order
    And a guest asking for this month's statement is asked to sign in

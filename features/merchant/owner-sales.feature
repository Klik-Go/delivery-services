@auth
Feature: An owner's Klik Go sales
  A store owner sees what their stores sold through Klik Go and what they earn, from the same
  ledger as the weekly payout, so the two always agree (docs/BUSINESS.md §5.3). Customer names,
  phones and addresses are never shown. Branch staff take orders but never see sales.

  Background:
    Given the pilot zone from the seed data
    And an owner of the stores "Lutong Bahay" and "Mangga ng Zambales" signed in with their authenticator app

  Scenario: The owner sees today's delivered sales, the commission and what they earn
    Given "Lutong Bahay" delivered a ₱200 order today with a ₱40 Klik Go commission
    When the owner opens their sales for today
    Then their sales are ₱200 from 1 delivered order
    And Klik Go's commission is ₱40 and they earn ₱160
    And the best seller is "Tapsilog"

  Scenario: A missed order shows as a lost sale
    Given "Mangga ng Zambales" missed a ₱200 order today because nobody confirmed it
    When the owner opens their sales for today
    Then 1 order was missed and ₱200 in sales was lost

  Scenario: The owner looks at one store at a time
    Given "Lutong Bahay" delivered a ₱200 order today with a ₱40 Klik Go commission
    When the owner opens today's sales of "Mangga ng Zambales"
    Then their sales are ₱0 from 0 delivered orders

  Scenario: The owner downloads the orders for their bookkeeping
    Given "Lutong Bahay" delivered a ₱200 order today with a ₱40 Klik Go commission
    When the owner downloads today's sales as a spreadsheet
    Then the spreadsheet lists that order with ₱160 earned
    And the spreadsheet has no customer phone number

  Scenario: Branch staff take orders but don't see sales
    Given a staff member of their store "Lutong Bahay" signed in with their authenticator app
    When the staff member opens the sales
    Then the staff member is told only the store owner sees sales

@auth @checkout
Feature: Closed stores are clear before checkout
  On Dec 23 a customer filled a cart and reached checkout before finding out the store was
  closed. The store page and the cart now say whether the store takes orders now and the first
  time an order can still be scheduled for later today, so every screen from the store page to
  checkout tells the customer the same thing. Placing an order at a closed store stays refused.

  Background:
    Given a signed-in customer delivering to Ayala Avenue, Makati

  Scenario: An open store's page and cart say it takes orders now
    When they open the store page of "Kape't Tinapay"
    Then the store page says the store is open
    When they ask for a quote for 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay"
    Then the cart says the store is open

  Scenario: A store its owner closed says so on its page and in the cart
    Given "Kape't Tinapay" is closed
    When they open the store page of "Kape't Tinapay"
    Then the store page says the store is closed with nothing to schedule today
    When they ask for a quote for 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay"
    Then the cart says the store is closed with nothing to schedule today
    When they order 2 "Kapeng Barako" with "Less sugar" from "Kape't Tinapay" paying "cod"
    Then the request is refused with code "CONFLICT"

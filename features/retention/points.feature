@auth @retention @points
Feature: Points and tiers are recorded now and shown when the owner launches them
  Each delivered order earns points on its items (1 point per ₱10 by default); a refund takes back
  the points for what was refunded. Customers see nothing until an admin switches on "Launch
  points", so tiers have history on launch day (docs/BUILD_PLAN.md Phase 14.10, OPEN_QUESTIONS Q42).

  Scenario: Delivering an order earns points, but customers can't see them yet
    Given a new customer "Lola" signs in on their phone
    When "Lola"'s order of 35000 centavos is delivered
    And the background jobs have caught up on points
    Then "Lola" has 35 points recorded
    And "Lola" sees no points anywhere in the app

  Scenario: A refund takes the points back
    Given a new customer "Lola" signs in on their phone
    And "Lola"'s paid order of 30100 centavos is delivered and has earned its points
    When 17450 centavos of "Lola"'s order is refunded
    And the background jobs have caught up on points
    Then "Lola" has 15 points recorded
    When the rest of "Lola"'s order is refunded
    And the background jobs have caught up on points
    Then "Lola" has 0 points recorded

  Scenario: Orders delivered before points existed are filled in with the same totals
    Given a new customer "Lola" signs in on their phone
    And "Lola" had orders of 35000, 12345 and 99999 centavos delivered before points existed
    When the background jobs have caught up on points
    Then "Lola" has 146 points recorded

  Scenario: Once the admin launches points, customers see their points and tier
    Given a new customer "Lola" signs in on their phone
    And an admin is signed in
    And "Lola"'s order of 60000 centavos is delivered
    And the background jobs have caught up on points
    When the admin sets Silver to start at 50 points and launches points
    Then "Lola" sees 60 points and the Silver tier
    And the admin sees the points recorded so far

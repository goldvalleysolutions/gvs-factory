# Claimed count is wrong after someone removes their claim

**Type:** Bug

Ana signed up for "Main dish" (needs 2), then removed her claim. The slot still says "1 of 2 claimed", even though nobody is listed. When Ben and Cy then tried to sign up, Cy got "This slot is already covered" though only Ben was on it.

## Steps to reproduce

1. Create an event with a slot that needs 2.
2. Claim it as Ana, then remove Ana's claim with "Remove my claim".
3. The pill still shows 1 of 2 claimed.

## Expected

- The count always matches the number of people listed on the slot.
- A slot can always be filled to its capacity, no matter how many times people sign up and remove themselves.

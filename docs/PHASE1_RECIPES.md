# Cooked-Food Recipe Estimates

These are proposed recipes for owner review. Ingredient quantities and finished weights are
estimates; ingredient nutrients come only from the local USDA Foundation Foods and SR Legacy ZIP
files. The generator verifies each FDC ID against its source description and rejects impossible
nutrient values.

Recipe ingredient grams are pre-cooking inputs where the source food is marked raw. Nutrients are
calculated from those raw inputs, then divided by the estimated finished cooked weight; raw grams
are not mislabeled as cooked grams. For meat dishes this means the recipe assumes roughly 75% meat
weight yield after cooking, while gravy, retained oil, and water make up the remainder of the
finished dish. Actual cooking loss and oil absorption vary. The Hilsa estimate uses 100 g raw
Atlantic herring for an 80 g cooked piece (an estimated 80% fish yield), and is explicitly a
substitute, not Hilsa nutrition data.

| Dish                                        | Finished weight / unit | Ingredient input amounts (FDC ID)                                                                                                                 |
| ------------------------------------------- | ---------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shingara                                    |           60 g / piece | 25 g all-purpose wheat flour (789890); 30 g raw red potato (2346402); 8 g soybean oil (171411)                                                    |
| Dudh cha                                    |            150 g / cup | 80 g tap water (173647); 60 g whole milk (746782); 10 g granulated sugar (746784); 2 g brewed green tea (171910)                                  |
| Biryani                                     |          250 g / plate | 100 g cooked white rice (168935); 80 g raw chicken breast (2646170); 20 g raw onion (170000); 20 g raw tomato (170457); 10 g soybean oil (171411) |
| Khichuri                                    |           250 g / bowl | 100 g cooked white rice (168935); 50 g cooked lentils (172421); 40 g raw red potato (2346402); 8 g soybean oil (171411)                           |
| Chicken curry                               |           200 g / bowl | 120 g raw chicken breast (2646170); 20 g raw onion (170000); 15 g raw tomato (170457); 10 g soybean oil (171411)                                  |
| Beef curry                                  |           200 g / bowl | 120 g raw beef chuck (2646174); 20 g raw onion (170000); 15 g raw tomato (170457); 10 g soybean oil (171411)                                      |
| Mutton curry                                |           200 g / bowl | 120 g raw ground lamb (174370); 20 g raw onion (170000); 15 g raw tomato (170457); 10 g soybean oil (171411)                                      |
| Hilsa / ilish (Atlantic herring substitute) |           80 g / piece | 100 g raw Atlantic herring (175116)                                                                                                               |
| Aloo bhorta                                 |           100 g / bowl | 70 g raw red potato (2346402); 15 g raw onion (170000); 5 g soybean oil (171411)                                                                  |
| Begun bhaji                                 |          100 g / piece | 90 g raw eggplant (2685577); 10 g soybean oil (171411)                                                                                            |
| Polao                                       |          250 g / plate | 150 g cooked white rice (168935); 10 g soybean oil (171411); 50 g raw chicken breast (2646170)                                                    |
| Tehari                                      |          250 g / plate | 150 g cooked white rice (168935); 60 g raw beef chuck (2646174); 30 g raw red potato (2346402); 8 g soybean oil (171411)                          |
| Rong cha                                    |            150 g / cup | 148 g tap water (173647); 2 g brewed green tea (171910)                                                                                           |
| Mishti doi                                  |           150 g / bowl | 140 g plain whole-milk yogurt (2259793); 10 g granulated sugar (746784)                                                                           |
| Rasgulla                                    |           30 g / piece | 25 g whole milk (746782); 5 g granulated sugar (746784)                                                                                           |
| Jilapi                                      |           50 g / piece | 30 g all-purpose wheat flour (789890); 15 g granulated sugar (746784); 5 g soybean oil (171411)                                                   |
| Puri                                        |           40 g / piece | 30 g all-purpose wheat flour (789890); 10 g soybean oil (171411)                                                                                  |
| Piyaju                                      |           60 g / piece | 25 g dry lentils (2644283); 10 g raw onion (170000); 8 g soybean oil (171411)                                                                     |

No recipe is duplicated. The catalogue currently has no recipe for shingara variants, samosa,
beguni, fuchka, chotpoti, or jhalmuri; these should remain manual or AI-understood entries until an
owner-reviewed recipe is added.

import pytest

from etl.catalogue import NOT_A_PRODUCT, UNCATEGORISED, categorise, item_type


@pytest.mark.parametrize(
    ("name", "category"),
    [
        # Names the old substring rules got wrong.
        ("LUNCH BOX I LOVE LONDON", "Kitchen and dining"),  # "box" made it homeware
        ("JUMBO BAG RED RETROSPOT", "Bags"),
        ("JUMBO SHOPPER VINTAGE RED PAISLEY", "Bags"),  # "jumbo" made it apparel
        ("TURKISH DELIGHT SCENTED SOAP", "Bath, health and comfort"),  # "light" in delight
        ("WHITE HANGING HEART T-LIGHT HOLDER", "Lighting and candles"),
        ("CHILLI LIGHTS", "Lighting and candles"),
        ("GARDENERS KNEELING PAD CUP OF TEA", "Garden"),
        ("HOT WATER BOTTLE TEA AND SYMPATHY", "Bath, health and comfort"),
        ("RUBY DROP CHANDELIER EARRINGS", "Jewellery and accessories"),
        ("PARTY METAL SIGN", "Home decor"),
        ("PAPER CHAIN KIT 50'S CHRISTMAS", "Christmas"),
        ("ELEPHANT CARNIVAL POUFFE", UNCATEGORISED),
    ],
)
def test_categories_follow_whole_words(name: str, category: str) -> None:
    assert categorise(name, "12345") == category


@pytest.mark.parametrize(
    ("code", "kind"),
    [
        ("POST", "postage"),
        ("DOT", "postage"),
        ("AMAZONFEE", "fee"),
        ("BANK CHARGES", "fee"),
        ("m", "adjustment"),
        ("gift_0001_20", "voucher"),
        ("85123A", "product"),
        ("PADS", "product"),
    ],
)
def test_item_type(code: str, kind: str) -> None:
    assert item_type(code) == kind


def test_non_products_never_get_a_product_category() -> None:
    assert categorise("POSTAGE", "POST") == NOT_A_PRODUCT

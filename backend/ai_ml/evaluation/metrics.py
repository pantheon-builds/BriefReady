def percentage(numerator: int, denominator: int) -> float:
    return 0.0 if denominator <= 0 else round(100 * numerator / denominator, 2)


def quote_exact_match_rate(results: list[dict]) -> float:
    if not results:
        return 0.0
    verified = sum(1 for item in results if item.get("quote_verified") is True)
    return percentage(verified, len(results))

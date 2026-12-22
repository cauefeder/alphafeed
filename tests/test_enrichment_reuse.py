from unittest.mock import patch
from backend.adapters import quant_report


def test_repeated_candidates_only_read_each_slug_once():
    calls = []
    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return [{"volume24hr": 0, "conditionId": "abc"}]

    def get(url, *, params, timeout):
        calls.append(params["slug"])
        return Response()

    with patch.object(quant_report.httpx, "get", get), patch("time.sleep"):
        rows = quant_report.fetch_gamma_enrichment(["alpha", "beta", "alpha"])
    assert calls == ["alpha", "beta"]
    assert rows["alpha"]["conditionId"] == "abc"

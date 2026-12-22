"""Only the latest uninterrupted, closed BTCUSDT spot history may be shared."""
import json
from unittest.mock import Mock
import pytest
from api import btc_hourly as api

H = 3_600_000
END = 500_000 * H


def rows():
    return [[i, '10', '12.5', '9', '10.35', '0', i+H-1, '0', 0, '0', '0', 'ignore']
            for i in range(END-721*H, END, H)]


def test_fixed_public_window_and_expiry():
    get = Mock(return_value=rows())
    payload, ttl = api.collect(fetch=get, clock=lambda: END+123_456)
    get.assert_called_once_with(END-1)
    assert 0 < ttl <= (H-123_456)//1000
    assert payload['schema']=='btc-hourly-v1'
    assert (payload['provider'], payload['symbol'],payload['instrument'],payload['interval']) == ('Binance','BTCUSDT','spot','1h')
    assert payload['through']==END and payload['observedAt']==END+123_456
    assert len(payload['bars'])==721 and payload['bars'][-1]==[END-H,10,12.5,9,10.35,0]
    assert 'ignore' not in json.dumps(payload)


@pytest.mark.parametrize('idx,value',[(0, END),(0, END-2*H),(6, END),(1,None),(2,'10'),(3,True),
                                     (1,'NaN'),(4,'Infinity'),(5,'-1'),(4,0),(3,'11'),(5,'1_000')])
def test_malformed_or_open_candle(idx,value):
    data=rows()
    data[-1][idx]=value
    with pytest.raises(ValueError):
        api.collect(fetch=lambda _:data, clock=lambda:END+100)


def test_no_gaps_duplicates_or_rollover():
    for raw in (None,{},rows()[1:],rows()+[[]],rows()[:400]+rows()[401:]+[rows()[-1]]):
        with pytest.raises(ValueError):
            api.collect(fetch=lambda _:raw,clock=lambda:END+20)
    times=iter([END+H-1, END+H])
    with pytest.raises(ValueError):
        api.collect(fetch=lambda _:rows(),clock=lambda:next(times))


def test_error_is_uncached_without_vendor_text(monkeypatch):
    monkeypatch.setattr(api,'collect',Mock(side_effect=TimeoutError('internal')))
    instance=Mock()
    api.handler.do_GET(instance)
    instance.send_response.assert_called_once_with(503)
    instance.send_header.assert_any_call('Cache-Control','no-store')
    assert json.loads(instance.wfile.write.call_args.args[0]) == {'status':'unavailable'}
